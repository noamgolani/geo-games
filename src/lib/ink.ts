import frankHebrew from '@fontsource/frank-ruhl-libre/files/frank-ruhl-libre-hebrew-500-normal.woff2?url';
import frankLatin from '@fontsource/frank-ruhl-libre/files/frank-ruhl-libre-latin-500-normal.woff2?url';
import type {
	ExpressionSpecification,
	FontFacesSpecification,
	GeoJSONSourceSpecification,
	LayerSpecification,
	Map
} from 'maplibre-gl';
import { drawings, point } from './marks';
import type { Street } from './streets';
import type { MapTokens } from './tokens';

export const wetInk = 1.7;
const casingMargin = 2.2;
const wetCasingMargin = 4;
const unscoredPencil = 0.6;

const unscored: ExpressionSpecification = ['to-boolean', ['get', 'unscored']];
const faint: ExpressionSpecification = ['to-boolean', ['get', 'faint']];

export const byZoom = (stops: number[][], scale = 1, margin = 0): ExpressionSpecification => [
	'interpolate',
	['exponential', 1.5],
	['zoom'],
	...stops.flatMap(([zoom = 0, width = 0]) => [zoom, width * scale + margin])
];

const pencilWidth = (stops: number[][]): ExpressionSpecification => [
	'interpolate',
	['exponential', 1.5],
	['zoom'],
	...stops.flatMap(([zoom = 0, width = 0]): (number | ExpressionSpecification)[] => [
		zoom,
		['case', faint, width, unscored, width * unscoredPencil, width]
	])
];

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

export const drawnUpTo = (color: string, progress: number): ExpressionSpecification => [
	'step',
	['line-progress'],
	color,
	Math.min(Math.max(progress, 0.001), 1),
	'transparent'
];

const round = { 'line-cap': 'round', 'line-join': 'round' } as const;

const labelFont = 'Frank Ruhl Libre';

export const labelFonts: FontFacesSpecification = {
	[labelFont]: [
		{ url: frankHebrew, 'unicode-range': ['U+0590-05FF', 'U+FB1D-FB4F'] },
		{ url: frankLatin, 'unicode-range': ['U+0000-00FF', 'U+2000-206F'] }
	]
};

const placeLayers = (tokens: MapTokens): LayerSpecification[] => [
	{ id: 'land', type: 'fill', source: 'land', paint: { 'fill-color': tokens.paper } },
	{ id: 'city', type: 'fill', source: 'city', paint: { 'fill-color': tokens.paper } },
	{
		id: 'city-edge',
		type: 'line',
		source: 'city',
		layout: round,
		paint: { 'line-color': tokens.cityEdge, 'line-width': 1 }
	},
	{ id: 'river', type: 'fill', source: 'water', paint: { 'fill-color': tokens.paper } },
	{
		id: 'water',
		type: 'line',
		source: 'water',
		paint: { 'line-color': tokens.water, 'line-width': 0.8 }
	},
	{
		id: 'coast',
		type: 'line',
		source: 'coast',
		layout: round,
		paint: { 'line-color': tokens.coast, 'line-width': 1.1 }
	}
];

const markLayers = (tokens: MapTokens): LayerSpecification[] => [
	{
		id: 'marks',
		type: 'symbol',
		source: 'marks',
		layout: {
			'icon-image': [
				'concat',
				'mark-',
				['get', 'drawing'],
				['case', ['get', 'known'], '-ink', '-pencil']
			],
			'icon-size': ['interpolate', ['linear'], ['zoom'], 11, 0.6, 14, 0.9, 16, 1.1],
			'symbol-sort-key': ['case', ['get', 'first'], 0, 1],
			'text-field': ['step', ['zoom'], '', 12.5, ['get', 'label']],
			'text-font': [labelFont],
			'text-size': 13,
			'text-variable-anchor': ['top', 'bottom', 'right', 'left'],
			'text-radial-offset': 1.1,
			'text-optional': true
		},
		paint: {
			'text-color': ['case', ['get', 'known'], tokens.named, tokens.inkMuted],
			'text-halo-color': tokens.paper,
			'text-halo-width': 2
		}
	}
];

const streetLayers = (tokens: MapTokens): LayerSpecification[] => [
	{
		id: 'casing',
		type: 'line',
		source: 'named',
		layout: round,
		paint: { 'line-color': tokens.casing, 'line-width': byZoom(tokens.namedWidth, 1, casingMargin) }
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
		id: 'pencil',
		type: 'line',
		source: 'streets',
		layout: round,
		paint: {
			'line-color': tokens.unnamed,
			'line-width': pencilWidth(tokens.unnamedWidth),
			'line-opacity': ['case', faint, tokens.faintOpacity, 1]
		}
	},
	{
		id: 'revealed',
		type: 'line',
		source: 'streets',
		filter: ['!', unscored],
		layout: { 'line-cap': 'butt', 'line-join': 'round', visibility: 'none' },
		paint: {
			'line-color': tokens.revealed,
			'line-width': byZoom(tokens.revealedWidth),
			'line-opacity': byZoom(tokens.revealedOpacity),
			'line-dasharray': [3, 2]
		}
	},
	{
		id: 'ink',
		type: 'line',
		source: 'named',
		layout: round,
		paint: { 'line-color': tokens.named, 'line-width': byZoom(tokens.namedWidth) }
	}
];

const penLayers = (tokens: MapTokens): LayerSpecification[] => [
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
	source: 'named',
	minzoom: 11,
	layout: {
		'symbol-placement': 'line',
		'symbol-spacing': 300,
		'text-field': ['get', 'he'],
		'text-font': [labelFont],
		'text-size': ['interpolate', ['linear'], ['zoom'], 12, 11, 15, 14],
		'text-offset': [0, 1]
	},
	paint: { 'text-color': tokens.named, 'text-halo-color': tokens.paper, 'text-halo-width': 2 }
});

const along = (first: number, second: number, t: number) =>
	3 * first * t * (1 - t) ** 2 + 3 * second * t ** 2 * (1 - t) + t ** 3;

export const inkLayers = (tokens: MapTokens) => [
	...placeLayers(tokens),
	...streetLayers(tokens),
	...penLayers(tokens),
	labelLayer(tokens),
	...markLayers(tokens)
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

const markIcon = (drawing: string, ink: string, paper: string) => {
	const context = new OffscreenCanvas(48, 48).getContext('2d');
	if (!context) return;
	context.scale(2, 2);
	context.fillStyle = paper;
	context.beginPath();
	context.arc(12, 12, 11.5, 0, 2 * Math.PI);
	context.fill();
	context.strokeStyle = ink;
	context.lineWidth = 1.6;
	context.lineCap = 'round';
	context.lineJoin = 'round';
	context.stroke(new Path2D(drawing));
	return context.getImageData(0, 0, 48, 48);
};

export const lines = (streets: Street[], labelled = false): GeoJSONSourceSpecification['data'] => ({
	type: 'FeatureCollection',
	features: streets.map((street) => ({
		type: 'Feature',
		id: street.code,
		properties: labelled
			? { he: street.he, unscored: street.unscored ?? false, faint: street.faint ?? false }
			: { unscored: street.unscored ?? false, faint: street.faint ?? false },
		geometry: { type: 'MultiLineString', coordinates: street.lines }
	}))
});

export const addMarkImages = (target: Map, tokens: MapTokens) => {
	for (const [name, drawing] of [['point', point], ...Object.entries(drawings)])
		for (const [tone, ink] of [
			['ink', tokens.named],
			['pencil', tokens.unnamed]
		]) {
			const icon = markIcon(drawing, ink, tokens.paper);
			if (icon) target.addImage(`mark-${name}-${tone}`, icon, { pixelRatio: 2 });
		}
};
