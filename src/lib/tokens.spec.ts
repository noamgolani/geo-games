import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { mapTokens } from './tokens';

const declared = new Map(
	[
		...readFileSync(new URL('tokens.css', import.meta.url), 'utf8').matchAll(
			/(--[\w-]+):\s*([^;]+);/gu
		)
	].map(([, name, value]) => [name, value])
);
const fromTokensFile = { getPropertyValue: (name: string) => declared.get(name) ?? '' };

test('the map reads its colours and widths from tokens.css', () => {
	const tokens = mapTokens(fromTokensFile);
	expect(tokens.paper).toBe('#ebe4d3');
	expect(tokens.named).toBe('#1d1c19');
	expect(tokens.namedWidth).toEqual([
		'interpolate',
		['exponential', 1.5],
		['zoom'],
		11,
		1.3,
		13,
		2.1,
		15,
		3.6,
		17,
		6
	]);
});

test('a token missing from tokens.css stops the map instead of drawing it wrong', () => {
	expect(() => mapTokens({ getPropertyValue: () => '' })).toThrow('--paper');
});
