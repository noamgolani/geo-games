import type { GeoJSONSource, Map, SymbolLayerSpecification } from 'maplibre-gl';
import { labelFont } from './marks';
import type { MapTokens } from './tokens';

export type Stamp = { name: string; label: [number, number]; total: number; complete: boolean };

const side = 32;
const sharpness = 2;

const frame = (color: string, paper?: string) => {
	const context = new OffscreenCanvas(side * sharpness, side * sharpness).getContext('2d');
	if (!context) return;
	context.scale(sharpness, sharpness);
	context.strokeStyle = color;
	if (paper) {
		context.fillStyle = paper;
		context.fillRect(0, 0, side, side);
		context.lineWidth = 2;
		context.strokeRect(1, 1, side - 2, side - 2);
	}
	context.lineWidth = 1;
	context.strokeRect(4, 4, side - 8, side - 8);
	return context.getImageData(0, 0, side * sharpness, side * sharpness);
};

const stretches: [number, number][] = [[20, 44]];
const inside: [number, number, number, number] = [18, 14, 46, 50];

export const stampLayer = (tokens: MapTokens, complete: boolean): SymbolLayerSpecification => ({
	id: complete ? 'stamps-complete' : 'stamps-half',
	type: 'symbol',
	source: 'stamps',
	minzoom: complete ? 0 : 12.5,
	filter: ['==', ['get', 'complete'], complete],
	layout: {
		'symbol-sort-key': ['-', ['get', 'total']],
		'icon-image': complete ? 'stamp-ink' : 'stamp-pencil',
		'icon-text-fit': 'both',
		'text-field': ['get', 'name'],
		'text-font': [labelFont],
		'text-size': ['interpolate', ['linear'], ['zoom'], 11, 11, 15, complete ? 19 : 16],
		'text-max-width': 8
	},
	paint: {
		'text-color': complete ? tokens.named : tokens.inkMuted,
		'text-halo-color': tokens.paper,
		'text-halo-width': 2
	}
});

export const stampFeatures = (stamps: Stamp[]) => ({
	type: 'FeatureCollection' as const,
	features: stamps.map(({ label, ...properties }) => ({
		type: 'Feature' as const,
		properties,
		geometry: { type: 'Point' as const, coordinates: label }
	}))
});

export const drawStamps = (target: Map, tokens: MapTokens, stamps: Stamp[]) => {
	const data = stampFeatures(stamps);
	const drawn = target.getSource<GeoJSONSource>('stamps');
	if (drawn) {
		drawn.setData(data);
		return;
	}
	for (const [name, image] of [
		['stamp-pencil', frame(tokens.unnamed)],
		['stamp-ink', frame(tokens.named, tokens.paper)]
	] as const)
		if (image)
			target.addImage(name, image, {
				pixelRatio: sharpness,
				stretchX: stretches,
				stretchY: stretches,
				content: inside
			});
	target.addSource('stamps', { type: 'geojson', data });
	target.addLayer(stampLayer(tokens, false));
	target.addLayer(stampLayer(tokens, true));
};
