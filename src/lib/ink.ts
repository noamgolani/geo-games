import type { ExpressionSpecification, LayerSpecification } from 'maplibre-gl';
import type { MapTokens } from './tokens';

export const wetInk = 1.7;
const casingMargin = 2.2;
const wetCasingMargin = 4;
const unscoredPencil = 0.6;

const unscored: ExpressionSpecification = ['to-boolean', ['get', 'unscored']];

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
		['case', unscored, width * unscoredPencil, width]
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

const streetLayers = (tokens: MapTokens): LayerSpecification[] => [
	{ id: 'paper', type: 'background', paint: { 'background-color': tokens.paper } },
	{
		id: 'pencil',
		type: 'line',
		source: 'streets',
		layout: round,
		paint: { 'line-color': tokens.unnamed, 'line-width': pencilWidth(tokens.unnamedWidth) }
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
			'line-dasharray': [3, 2]
		}
	},
	{
		id: 'casing',
		type: 'line',
		source: 'named',
		layout: round,
		paint: { 'line-color': tokens.casing, 'line-width': byZoom(tokens.namedWidth, 1, casingMargin) }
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

const along = (first: number, second: number, t: number) =>
	3 * first * t * (1 - t) ** 2 + 3 * second * t ** 2 * (1 - t) + t ** 3;

export const inkLayers = (tokens: MapTokens) => [...streetLayers(tokens), ...penLayers(tokens)];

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
