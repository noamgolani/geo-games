import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { cubicBezier, drying, inkLayers, lines, penWidths, wetInk } from './ink';
import type { Street } from './streets';
import { byZoom, mapTokens } from './tokens';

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

test('the easing curve starts at 0, ends at 1 and front-loads the motion', () => {
	const ease = cubicBezier('cubic-bezier(0.2, 0.7, 0.2, 1)');
	expect(ease(0)).toBeCloseTo(0, 5);
	expect(ease(1)).toBeCloseTo(1, 5);
	expect(ease(0.25)).toBeGreaterThan(0.5);
	expect(ease(0.5)).toBeGreaterThan(ease(0.25));
});

test('ink dries from its wet width to the settled one without widening again, and stays there', () => {
	const ease = cubicBezier(tokens.ease);
	const widths = [0, 0.25, 0.5, 0.75, 1].map((share) => drying(ease, share));
	expect(widths[0]).toBeCloseTo(wetInk, 5);
	expect(widths).toEqual(widths.toSorted((a, b) => b - a));
	expect(widths.at(-1)).toBeCloseTo(1, 5);
	expect(drying(ease, 3)).toBe(widths.at(-1));
});

test('a street under the pen hides its ink, casing and label by feature state, which reloads no tiles', () => {
	const underPen = ['case', ['boolean', ['feature-state', 'pen'], false], 0, 1];
	expect(paint('ink')?.['line-opacity' as never]).toEqual(underPen);
	expect(paint('casing')?.['line-opacity' as never]).toEqual(underPen);
	expect(paint('labels')?.['text-opacity' as never]).toEqual(underPen);
});

test('a landmark label is drawn under the ink and placed after the streets have claimed their room', () => {
	const symbols = inkLayers(tokens).filter((layer) => layer.type === 'symbol');
	expect(symbols.map((layer) => [layer.id, layer.source])).toEqual([
		['mark-labels', 'marks'],
		['beach-labels', 'marks'],
		['keep-clear', 'named'],
		['labels', 'named'],
		['marks', 'marks']
	]);
	const ids = inkLayers(tokens).map((layer) => layer.id);
	expect(ids.indexOf('mark-labels')).toBeLessThan(ids.indexOf('ink'));
});

test('after the reveal the missed streets recede at whole-city zoom so the named ink stays darkest', () => {
	expect(paint('revealed')?.['line-opacity' as never]).toEqual(
		byZoom([
			[11, 0.45],
			[13.5, 1]
		])
	);
});

test('the river is filled water above the city edge and under the coast and every street, with no bank line', () => {
	const ids = inkLayers(tokens).map((layer) => layer.id);
	expect(ids.indexOf('river')).toBeGreaterThan(ids.indexOf('city-edge'));
	expect(ids.indexOf('river')).toBeLessThan(ids.indexOf('coast'));
	expect(ids.indexOf('river')).toBeLessThan(ids.indexOf('casing'));
	expect(paint('river')).toEqual({ 'fill-color': '#94bbd0' });
	expect(ids).not.toContain('water');
});

test('a park is a green wash above the city fill and under the border, the water and every street, with no outline', () => {
	const ids = inkLayers(tokens).map((layer) => layer.id);
	expect(ids.slice(0, 5)).toEqual(['land', 'city', 'park', 'city-edge', 'river']);
	expect(paint('park')).toEqual({ 'fill-color': '#c4d3aa' });
});

test('the paper casing lies under the pencil, so a pencil street that meets named ink touches it', () => {
	const ids = inkLayers(tokens).map((layer) => layer.id);
	expect(ids.indexOf('casing')).toBeLessThan(ids.indexOf('pencil'));
	expect(ids.indexOf('pen-casing')).toBeLessThan(ids.indexOf('pencil'));
	expect(ids.indexOf('casing')).toBeGreaterThan(ids.indexOf('coast'));
});

const piece = (east: number, north: number): [number, number][] => [
	[34.78, 32.08],
	[34.78 + east, 32.08 + north]
];

const street = (pieces: [number, number][][]) =>
	({ code: 1, he: 'המדינה', en: [], type: 'street', km: 1, lines: pieces }) satisfies Street;

test('a short street in pieces carries its name once, on its longest piece on the ground', () => {
	const across = piece(0.001, 0);
	const along = piece(0, 0.0009);
	const stub = piece(0.0001, 0);
	expect(lines([street([across, along, stub])], true)).toEqual({
		type: 'FeatureCollection',
		features: [
			{
				type: 'Feature',
				id: 1,
				properties: { he: 'המדינה' },
				geometry: { type: 'MultiLineString', coordinates: [along] }
			},
			{
				type: 'Feature',
				id: 1,
				properties: {},
				geometry: { type: 'MultiLineString', coordinates: [across, stub] }
			}
		]
	});
});

test('every piece of a street at least half a kilometre long carries its name', () => {
	const long = piece(0, 0.02);
	const half = piece(0, 0.0046);
	const short = piece(0, 0.0044);
	expect(lines([street([short, long, half])], true)).toEqual({
		type: 'FeatureCollection',
		features: [
			{
				type: 'Feature',
				id: 1,
				properties: { he: 'המדינה' },
				geometry: { type: 'MultiLineString', coordinates: [long, half] }
			},
			{
				type: 'Feature',
				id: 1,
				properties: {},
				geometry: { type: 'MultiLineString', coordinates: [short] }
			}
		]
	});
});

test('a street that is not named carries no name, and all its pieces are one feature', () => {
	const pieces = [piece(0, 0.02), piece(0, 0.0001)];
	expect(lines([street(pieces)])).toEqual({
		type: 'FeatureCollection',
		features: [
			{
				type: 'Feature',
				id: 1,
				properties: {},
				geometry: { type: 'MultiLineString', coordinates: pieces }
			}
		]
	});
});
