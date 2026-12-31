import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { cityTotals } from './boards-rules.ts';
import { totalsOf } from './boards-score.ts';
import { matcher, newProgress, unpack } from './engine.ts';

const lookup = matcher(unpack(JSON.parse(readFileSync('static/streets.json', 'utf8'))));

test('a score is whole streets and metres, and the whole city comes to its totals', () => {
	const named = lookup.streets.map(({ code }) => code);
	expect(totalsOf(lookup, newProgress())).toEqual([0, 0]);
	expect(totalsOf(lookup, { ...newProgress(), named })).toEqual(Object.values(cityTotals));
});
