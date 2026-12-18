import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { mapTokens, milliseconds } from './tokens';

const declared = new Map(
	[
		...readFileSync(new URL('tokens.css', import.meta.url), 'utf8').matchAll(
			/(--[\w-]+):\s*([^;]+);/gu
		)
	].map(([, name, value]) => [name, value])
);
const fromTokensFile = { getPropertyValue: (name: string) => declared.get(name) ?? '' };

test('the map reads its colours, widths and timing from tokens.css', () => {
	const tokens = mapTokens(fromTokensFile);
	expect(tokens.paper).toBe('#ebe4d3');
	expect(tokens.named).toBe('#1d1c19');
	expect(tokens.namedWidth).toEqual([
		[11, 1.3],
		[13, 2.1],
		[15, 3.6],
		[17, 6]
	]);
	expect(tokens.draw).toBe(650);
	expect(tokens.maxZoom).toBe(16);
	expect(tokens.panMarginKm).toBe(3);
});

test('a token missing from tokens.css stops the map instead of drawing it wrong', () => {
	expect(() => mapTokens({ getPropertyValue: () => '' })).toThrow('--paper');
});

test('a duration reads the same whether written in ms or as the minifier writes it in s', () => {
	expect(milliseconds('900ms')).toBe(900);
	expect(milliseconds('.9s')).toBe(900);
	expect(milliseconds('0.65s')).toBe(650);
});
