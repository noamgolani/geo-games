import frankHebrew from '@fontsource/frank-ruhl-libre/files/frank-ruhl-libre-hebrew-500-normal.woff2?url';
import frankLatin from './fonts/frank-ruhl-libre-latin-500.woff2?url';
import type {
	ExpressionSpecification,
	FontFacesSpecification,
	GeoJSONSourceSpecification,
	LayerSpecification,
	Map,
	StyleSpecification
} from 'maplibre-gl';
import { beachLabelLayer, beachLayers } from './sand';
import { keepClearLayer, labelFont, markLabelLayer, markLayers, namedStreets } from './marks';
import { kmPerDegree } from './limits';
import type { Street } from './streets';
import { byZoom, ifState, type MapTokens } from './tokens';

export const wetInk = 1.7;
const casingMargin = 2.2;
const wetCasingMargin = 4;

export const penWidths = (tokens: MapTokens, wetness: number) => {
	const wet = (wetness - 1) / (wetInk - 1);
	return {
		ink: byZoom(tokens.namedWidth, wetness),
		casing: byZoom(
			tokens.namedWidth,
			wetness,
			casingMargin + wet * (wetCasingMargin - casingMargin)
		)
	};
};

export const drying = (ease: (share: number) => number, share: number) =>
	wetInk - (wetInk - 1) * ease(Math.min(1, share));

export const drawnUpTo = (color: string, progress: number): ExpressionSpecification => [
	'step',
	['line-progress'],
	color,
	Math.min(Math.max(progress, 0.001), 1),
	'transparent'
];

export const drawPen = (target: Map, tokens: MapTokens, drawn: number) => {
	target.setPaintProperty('pen', 'line-gradient', drawnUpTo(tokens.named, drawn));
	target.setPaintProperty('pen-casing', 'line-gradient', drawnUpTo(tokens.casing, drawn));
};

export const wetPen = (target: Map, tokens: MapTokens, wetness: number, duration = 300) => {
	const widths = penWidths(tokens, wetness);
	for (const [layer, width] of [
		['pen', widths.ink],
		['pen-casing', widths.casing]
	] as const) {
		target.setPaintProperty(layer, 'line-width-transition', { duration });
		target.setPaintProperty(layer, 'line-width', width);
	}
};

const round = { 'line-cap': 'round', 'line-join': 'round' } as const;

const unlessUnderPen = ifState('pen', 0, 1);

export const labelFonts: FontFacesSpecification = {
	[labelFont]: [
		{ url: frankHebrew, 'unicode-range': ['U+0590-05FF', 'U+FB1D-FB4F'] },
		{ url: frankLatin, 'unicode-range': ['U+0000-00FF', 'U+2000-206F'] }
	]
};

const onGround = (kind: string) => ({
	source: 'ground',
	filter: ['==', ['get', 'kind'], kind] satisfies ExpressionSpecification
});

const placeLayers = (tokens: MapTokens, land: string): LayerSpecification[] => [
	{ id: 'land', type: 'fill', ...onGround('land'), paint: { 'fill-color': land } },
	{ id: 'city', type: 'fill', ...onGround('city'), paint: { 'fill-color': tokens.paper } },
	{ id: 'park', type: 'fill', ...onGround('park'), paint: { 'fill-color': tokens.park } },
	{
		id: 'casing',
		type: 'line',
		...namedStreets,
		layout: round,
		paint: {
			'line-color': tokens.casing,
			'line-width': byZoom(tokens.namedWidth, 1, casingMargin),
			'line-opacity': unlessUnderPen
		}
	},
	{
		id: 'pen-casing',
		type: 'line',
		source: 'pen',
		layout: round,
		paint: {
			'line-width': penWidths(tokens, wetInk).casing,
			'line-gradient': drawnUpTo(tokens.casing, 0)
		}
	},
	{
		id: 'city-edge',
		type: 'line',
		...onGround('city'),
		paint: { 'line-color': tokens.cityEdge, 'line-width': 1, 'line-dasharray': [6, 2, 1, 2] }
	},
	{ id: 'river', type: 'fill', ...onGround('water'), paint: { 'fill-color': tokens.water } },
	...beachLayers(tokens),
	{
		id: 'coast',
		type: 'line',
		...onGround('coast'),
		layout: round,
		paint: { 'line-color': tokens.coast, 'line-width': 1.1 }
	}
];

const streetLayers = (tokens: MapTokens): LayerSpecification[] => [
	{
		id: 'pencil',
		type: 'line',
		source: 'streets',
		layout: round,
		paint: {
			'line-color': tokens.unnamed,
			'line-width': byZoom(tokens.unnamedWidth)
		}
	},
	{
		id: 'trees',
		type: 'circle',
		source: 'named',
		minzoom: 13,
		filter: ['==', ['get', 'zoom'], ['zoom']],
		paint: {
			'circle-color': tokens.tree,
			'circle-radius': ['get', 'radius'],
			'circle-opacity': unlessUnderPen
		}
	}
];

const penLayers = (tokens: MapTokens): LayerSpecification[] => [
	{
		id: 'ink',
		type: 'line',
		...namedStreets,
		layout: round,
		paint: {
			'line-color': tokens.named,
			'line-width': byZoom(tokens.namedWidth),
			'line-opacity': unlessUnderPen
		}
	},
	{
		id: 'pen',
		type: 'line',
		source: 'pen',
		layout: round,
		paint: {
			'line-width': penWidths(tokens, wetInk).ink,
			'line-gradient': drawnUpTo(tokens.named, 0)
		}
	}
];

const labelLayer = (tokens: MapTokens): LayerSpecification => ({
	id: 'labels',
	type: 'symbol',
	...namedStreets,
	minzoom: 11,
	layout: {
		'symbol-placement': 'line',
		'symbol-spacing': 300,
		'text-field': [
			'step',
			['zoom'],
			['case', ['>', ['to-number', ['get', 'he'], 0], 0], '', ['get', 'he']],
			15,
			['get', 'he']
		],
		'text-font': [labelFont],
		'text-size': ['interpolate', ['linear'], ['zoom'], 12, 11, 15, 14],
		'text-offset': [0, 1]
	},
	paint: {
		'text-color': tokens.named,
		'text-halo-color': tokens.halo,
		'text-halo-width': 3,
		'text-opacity': unlessUnderPen
	}
});

const along = (first: number, second: number, t: number) =>
	3 * first * t * (1 - t) ** 2 + 3 * second * t ** 2 * (1 - t) + t ** 3;

export const inkLayers = (tokens: MapTokens, land = tokens.paper) => [
	...placeLayers(tokens, land),
	...streetLayers(tokens),
	markLabelLayer(tokens),
	beachLabelLayer(tokens),
	...penLayers(tokens),
	keepClearLayer,
	labelLayer(tokens),
	...markLayers()
];

export const cubicBezier = (curve: string) => {
	const [x1 = 0, y1 = 0, x2 = 1, y2 = 1] = curve.match(/-?[\d.]+/gu)?.map(Number) ?? [];
	return (x: number) => {
		let low = 0;
		let high = 1;
		for (let step = 0; step < 24; step += 1) {
			const middle = (low + high) / 2;
			if (along(x1, x2, middle) < x) low = middle;
			else high = middle;
		}
		return along(y1, y2, (low + high) / 2);
	};
};

const ownLabelKm = 0.5;

const km = (line: [number, number][]) =>
	line.slice(1).reduce((total, [lng, lat], index) => {
		const [fromLng, fromLat] = line[index] ?? [lng, lat];
		const across = (lng - fromLng) * Math.cos((lat * Math.PI) / 180);
		return total + Math.hypot(across, lat - fromLat) * kmPerDegree;
	}, 0);

const carriesName = (pieces: [number, number][][]) => {
	const longest = pieces.reduce<[number, number][]>(
		(best, piece) => (km(piece) > km(best) ? piece : best),
		[]
	);
	return (piece: [number, number][]) => piece === longest || km(piece) >= ownLabelKm;
};

const feature = (code: number, properties: { he?: string }, coordinates: [number, number][][]) =>
	coordinates.length > 0
		? [
				{
					type: 'Feature' as const,
					id: code,
					properties,
					geometry: { type: 'MultiLineString' as const, coordinates }
				}
			]
		: [];

export const lines = (streets: Street[], labelled = false) => ({
	type: 'FeatureCollection' as const,
	features: streets.flatMap((street) => {
		const named = labelled ? carriesName(street.lines) : () => false;
		return [
			...feature(street.code, { he: street.he }, street.lines.filter(named)),
			...feature(
				street.code,
				{},
				street.lines.filter((piece) => !named(piece))
			)
		];
	})
});

type Features = Extract<GeoJSONSourceSpecification['data'], { features: unknown }>['features'];

export const collection = (features: Features) => ({
	type: 'FeatureCollection' as const,
	features
});

const tolerance = 0.05;

export const mapStyle = (
	streets: Street[],
	tokens: MapTokens,
	land: string,
	first: Record<'ground' | 'beach' | 'marks', Features>
): StyleSpecification => ({
	version: 8,
	sources: {
		marks: { type: 'geojson', data: collection(first.marks) },
		named: { type: 'geojson', data: lines([]), maxzoom: tokens.maxZoom, tolerance },
		pen: {
			type: 'geojson',
			data: lines([]),
			lineMetrics: true,
			maxzoom: tokens.maxZoom,
			tolerance
		},
		ground: { type: 'geojson', data: collection(first.ground), maxzoom: tokens.maxZoom },
		beach: { type: 'geojson', data: collection(first.beach), maxzoom: tokens.maxZoom, tolerance },
		streets: { type: 'geojson', data: lines(streets), maxzoom: tokens.maxZoom, tolerance }
	},
	'font-faces': labelFonts,
	layers: inkLayers(tokens, land)
});
