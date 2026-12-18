import { readFileSync } from 'node:fs';
import { validateStyleMin } from '@maplibre/maplibre-gl-style-spec';
import { expect, test } from 'vitest';
import { byZoom, cubicBezier, inkLayers, labelFonts, penWidths } from './ink';
import { mapTokens } from './tokens';

const declared = new Map(
	[
		...readFileSync(new URL('tokens.css', import.meta.url), 'utf8').matchAll(
			/(--[\w-]+):\s*([^;]+);/gu
		)
	].map(([, name, value]) => [name, value])
);
const tokens = mapTokens({ getPropertyValue: (name: string) => declared.get(name) ?? '' });
const paint = (id: string) => inkLayers(tokens).find((layer) => layer.id === id)?.paint;

test('a settled pen stroke is exactly as wide as the other named streets', () => {
	const settled = penWidths(tokens, 1);
	expect(settled.ink).toEqual(paint('ink')?.['line-width' as never]);
	expect(settled.casing).toEqual(paint('casing')?.['line-width' as never]);
});

test('wet ink is 1.7 times the ink width with a casing 4 px wider', () => {
	expect(penWidths(tokens, 1.7).ink).toEqual(byZoom(tokens.namedWidth, 1.7));
	expect(penWidths(tokens, 1.7).casing).toEqual(byZoom(tokens.namedWidth, 1.7, 4));
});

test('bridges and access roads are drawn in thinner pencil', () => {
	expect(paint('pencil')?.['line-width' as never]).toContainEqual([
		'case',
		['to-boolean', ['get', 'unscored']],
		0.4 * 0.6,
		0.4
	]);
});

test('the easing curve starts at 0, ends at 1 and front-loads the motion', () => {
	const ease = cubicBezier('cubic-bezier(0.2, 0.7, 0.2, 1)');
	expect(ease(0)).toBeCloseTo(0, 5);
	expect(ease(1)).toBeCloseTo(1, 5);
	expect(ease(0.25)).toBeGreaterThan(0.5);
	expect(ease(0.5)).toBeGreaterThan(ease(0.25));
});

test('the map style passes MapLibre validation, which the map skips at start-up', () => {
	const lines = { type: 'geojson', data: { type: 'FeatureCollection', features: [] } } as const;
	expect(
		validateStyleMin({
			version: 8,
			sources: {
				streets: lines,
				named: lines,
				pen: { ...lines, lineMetrics: true },
				land: lines,
				water: lines,
				city: lines,
				coast: lines,
				marks: lines
			},
			'font-faces': labelFonts,
			layers: inkLayers(tokens)
		})
	).toEqual([]);
});

test('only named streets carry labels; the other symbols are the landmark marks', () => {
	const symbols = inkLayers(tokens).filter((layer) => layer.type === 'symbol');
	expect(symbols.map((layer) => [layer.id, layer.source])).toEqual([
		['labels', 'named'],
		['marks', 'marks']
	]);
});
