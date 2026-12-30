import frankHebrew from '@fontsource/frank-ruhl-libre/files/frank-ruhl-libre-hebrew-500-normal.woff2?url';
import frankLatin from '@fontsource/frank-ruhl-libre/files/frank-ruhl-libre-latin-500-normal.woff2?url';
import type {
	ExpressionSpecification,
	FilterSpecification,
	FontFacesSpecification,
	GeoJSONSourceSpecification,
	LayerSpecification,
	StyleSpecification,
	SymbolLayerSpecification
} from 'maplibre-gl';
import { beachLabelLayer, beachLayers } from './sand';
import { keepClearLayer, labelFont, markLabelLayer, markLayers } from './marks';
import { km, newName } from './new-name';
import { ground } from './places';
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

const round = { 'line-cap': 'round', 'line-join': 'round' } as const;

const unlessUnderPen = ifState('pen', 0, 1);

const drawn: FilterSpecification = ['!', ['has', 'fresh']];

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

const placeLayers = (tokens: MapTokens): LayerSpecification[] => [
	{ id: 'land', type: 'fill', ...onGround('land'), paint: { 'fill-color': tokens.paper } },
	{ id: 'city', type: 'fill', ...onGround('city'), paint: { 'fill-color': tokens.paper } },
	{ id: 'park', type: 'fill', ...onGround('park'), paint: { 'fill-color': tokens.park } },
	{
		id: 'casing',
		type: 'line',
		source: 'named',
		filter: drawn,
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
	}
];

const penLayers = (tokens: MapTokens): LayerSpecification[] => [
	{
		id: 'ink',
		type: 'line',
		source: 'named',
		filter: drawn,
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

const nameLayer = (
	tokens: MapTokens,
	id: string,
	filter: FilterSpecification,
	layout: SymbolLayerSpecification['layout']
): SymbolLayerSpecification => ({
	id,
	type: 'symbol',
	source: 'named',
	minzoom: 11,
	filter,
	layout: {
		'text-field': ['get', 'he'],
		'text-font': [labelFont],
		'text-size': ['interpolate', ['linear'], ['zoom'], 12, 11, 15, 14],
		...layout
	},
	paint: {
		'text-color': tokens.named,
		'text-halo-color': tokens.halo,
		'text-halo-width': 3,
		'text-opacity': unlessUnderPen
	}
});

const newNameLayers = (tokens: MapTokens) => [
	nameLayer(tokens, 'new-names-level', ['has', 'anchor'], {
		'text-variable-anchor-offset': [
			'case',
			['==', ['get', 'anchor'], 'top'],
			['literal', ['top', [0, 0.8], 'bottom', [0, -0.8]]],
			['literal', ['left', [0.8, 0], 'right', [-0.8, 0]]]
		]
	}),
	nameLayer(tokens, 'new-names', ['all', ['has', 'fresh'], ['!', ['has', 'anchor']]], {
		'symbol-placement': 'line-center',
		'text-size': ['interpolate', ['linear'], ['zoom'], 12, 11, 15, 14, 17, 14, 18, 5],
		'text-offset': [0, 1]
	})
];

const along = (first: number, second: number, t: number) =>
	3 * first * t * (1 - t) ** 2 + 3 * second * t ** 2 * (1 - t) + t ** 3;

export const inkLayers = (tokens: MapTokens) => [
	...placeLayers(tokens),
	...streetLayers(tokens),
	markLabelLayer(tokens),
	beachLabelLayer(tokens),
	...penLayers(tokens),
	keepClearLayer,
	nameLayer(tokens, 'labels', drawn, {
		'symbol-placement': 'line',
		'symbol-spacing': 300,
		'text-offset': [0, 1]
	}),
	...newNameLayers(tokens),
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

export const lines = (
	streets: Street[],
	labelled = false,
	fresh: number[] = [],
	zoom = 0,
	clear?: Parameters<typeof newName>[2]
): GeoJSONSourceSpecification['data'] => ({
	type: 'FeatureCollection',
	features: streets.flatMap((street) => {
		const isNew = fresh.includes(street.code);
		const named = labelled && !isNew ? carriesName(street.lines) : () => false;
		return [
			...feature(street.code, { he: street.he }, street.lines.filter(named)),
			...feature(
				street.code,
				{},
				street.lines.filter((piece) => !named(piece))
			),
			...(isNew ? [newName(street, zoom, clear)] : [])
		];
	})
});

const nothing: GeoJSONSourceSpecification['data'] = { type: 'FeatureCollection', features: [] };

const tolerance = 0.05;

export const mapStyle = (streets: Street[], tokens: MapTokens): StyleSpecification => ({
	version: 8,
	sources: {
		streets: { type: 'geojson', data: lines(streets), maxzoom: tokens.maxZoom, tolerance },
		named: { type: 'geojson', data: lines([]), maxzoom: tokens.maxZoom, tolerance },
		pen: {
			type: 'geojson',
			data: lines([]),
			lineMetrics: true,
			maxzoom: tokens.maxZoom,
			tolerance
		},
		ground: { type: 'geojson', data: ground(), maxzoom: tokens.maxZoom },
		beach: { type: 'geojson', data: nothing, maxzoom: tokens.maxZoom, tolerance },
		marks: { type: 'geojson', data: nothing }
	},
	'font-faces': labelFonts,
	layers: inkLayers(tokens)
});
