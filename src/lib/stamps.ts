import type { GeoJSONSource, LayerSpecification, Map, SymbolLayerSpecification } from 'maplibre-gl';
import { labelFont } from './marks';
import { ifState, type MapTokens } from './tokens';

export { neighbourhoodSets } from './sets.ts';

export type AreaFile = {
	codes: number[];
	edges: [number, number][][];
	areas: number[][][];
	parks: number[];
	beaches: [number, number][];
};

type Polygon = [number, number][][];

export const areasOf = (
	{ codes, edges, areas, parks: owners, beaches }: AreaFile,
	parks: Polygon[],
	colors: Pick<MapTokens, 'awake' | 'awakePark'>
) => {
	const painted = (id: number, color: string, coordinates: Polygon[]) => ({
		type: 'Feature' as const,
		id,
		properties: { color },
		geometry: { type: 'MultiPolygon' as const, coordinates }
	});
	return {
		beaches,
		features: [
			...areas.map((rings, index) =>
				painted(
					codes[index] ?? 0,
					colors.awake,
					rings.map((ring) => [
						ring.flatMap((edge) => (edge < 0 ? edges[~edge]?.toReversed() : edges[edge]) ?? [])
					])
				)
			),
			...parks.map((park, index) => painted(owners[index] ?? 0, colors.awakePark, [park]))
		]
	};
};

export type Areas = ReturnType<typeof areasOf>;

export type Stamp = { code: number; name: string; label: [number, number]; total: number };

export const areaLayer: LayerSpecification = {
	id: 'areas',
	type: 'fill',
	source: 'areas',
	paint: {
		'fill-color': ['get', 'color'],
		'fill-opacity': ifState('awake', 1, 0)
	}
};

export const stampLayer = (tokens: MapTokens): SymbolLayerSpecification => ({
	id: 'stamps',
	type: 'symbol',
	source: 'stamps',
	layout: {
		'symbol-sort-key': ['-', ['get', 'total']],
		'text-field': [
			'step',
			['zoom'],
			['case', ['get', 'crowded'], '', ['get', 'name']],
			12,
			['get', 'name']
		],
		'text-font': [labelFont],
		'text-size': ['interpolate', ['linear'], ['zoom'], 11, 10, 12, 11.5, 13, 15, 15, 19],
		'text-max-width': 8,
		'text-variable-anchor': ['center', 'top', 'bottom'],
		'text-radial-offset': ['step', ['zoom'], 0.9, 13, 0.5],
		'text-padding': ['step', ['zoom'], 0, 13, 2]
	},
	paint: {
		'text-color': tokens.named,
		'text-halo-color': tokens.awake,
		'text-halo-width': ['interpolate', ['linear'], ['zoom'], 10, 2, 13, 3.5, 15, 4.5]
	}
});

export const stampFeatures = (stamps: Stamp[]) => {
	const kept: Stamp['label'][] = [];
	return {
		type: 'FeatureCollection' as const,
		features: stamps
			.toSorted((a, b) => b.total - a.total)
			.map(({ label, name, total }) => {
				const crowded = kept.some(
					([lng, lat]) => Math.abs(label[0] - lng) < 0.022 && Math.abs(label[1] - lat) < 0.01
				);
				if (!crowded) kept.push(label);
				return {
					type: 'Feature' as const,
					properties: { name, total, crowded },
					geometry: { type: 'Point' as const, coordinates: label }
				};
			})
	};
};

export const openStamps = (target: Map, tokens: MapTokens, file: AreaFile, parks: Polygon[]) => {
	const { features, beaches } = areasOf(file, parks, tokens);
	target.addSource('areas', {
		type: 'geojson',
		data: { type: 'FeatureCollection', features },
		maxzoom: tokens.maxZoom,
		tolerance: 0.05
	});
	target.addLayer(areaLayer, 'city-edge');
	target.addSource('stamps', { type: 'geojson', data: stampFeatures([]) });
	target.addLayer(stampLayer(tokens), 'marks');
	let drawn: Stamp[] = [];
	const wake = (stamps: Stamp[], awake: boolean) => {
		for (const { code } of stamps) {
			target.setFeatureState({ source: 'areas', id: code }, { awake });
			for (const [beach, area] of beaches)
				if (area === code) target.setFeatureState({ source: 'beach', id: beach }, { awake });
		}
	};
	return (stamps: Stamp[]) => {
		if (JSON.stringify(stamps) === JSON.stringify(drawn)) return;
		wake(drawn, false);
		wake(stamps, true);
		drawn = stamps;
		target.getSource<GeoJSONSource>('stamps')?.setData(stampFeatures(stamps));
	};
};
