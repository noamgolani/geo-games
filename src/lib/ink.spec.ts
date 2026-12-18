import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { byZoom, cubicBezier, inkLayers, penWidths } from './ink';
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
		['to-boolean', ['get', 'faint']],
		0.4,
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

test('only named streets carry labels; the other symbols are the landmark marks', () => {
	const symbols = inkLayers(tokens).filter((layer) => layer.type === 'symbol');
	expect(symbols.map((layer) => [layer.id, layer.source])).toEqual([
		['labels', 'named'],
		['marks', 'marks']
	]);
});

test('after the reveal the missed streets recede at whole-city zoom so the named ink stays darkest', () => {
	expect(paint('revealed')?.['line-opacity' as never]).toEqual(
		byZoom([
			[11, 0.45],
			[13.5, 1]
		])
	);
});

test('the river is filled with paper above the city edge, so a border along the river is not drawn inside it', () => {
	const ids = inkLayers(tokens).map((layer) => layer.id);
	expect(ids.indexOf('river')).toBeGreaterThan(ids.indexOf('city-edge'));
	expect(ids.indexOf('river')).toBeLessThan(ids.indexOf('water'));
});

test('a faint lane is drawn in pencil at full width but at the faint opacity, and inks like any street once named', () => {
	expect(paint('pencil')?.['line-opacity' as never]).toEqual([
		'case',
		['to-boolean', ['get', 'faint']],
		0.45,
		1
	]);
	expect(paint('ink')?.['line-opacity' as never]).toBeUndefined();
});

test('the paper casing lies under the pencil, so a pencil street that meets named ink touches it', () => {
	const ids = inkLayers(tokens).map((layer) => layer.id);
	expect(ids.indexOf('casing')).toBeLessThan(ids.indexOf('pencil'));
	expect(ids.indexOf('pen-casing')).toBeLessThan(ids.indexOf('pencil'));
	expect(ids.indexOf('casing')).toBeGreaterThan(ids.indexOf('water'));
});
