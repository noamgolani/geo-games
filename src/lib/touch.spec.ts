import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { guess, matcher, newProgress, type Progress, reveal, score } from './engine';
import { type Street, type StreetFile, unpack } from './streets';
import { touchOf } from './touch';

const street = (code: number, he: string, ...line: [number, number][]): Street => ({
	code,
	he,
	en: [],
	type: 'רחוב',
	km: 1,
	lines: [line]
});

const streets = [
	street(1, 'דיזנגוף', [34.77, 32.08], [34.78, 32.08]),
	street(2, 'פרישמן', [34.78, 32.07], [34.78, 32.08], [34.78, 32.09]),
	street(3, 'אלנבי', [34.78, 32.09], [34.79, 32.09]),
	street(4, 'פרויד', [34.9, 32.2], [34.9, 32.3]),
	street(5, 'ענתבי', [34.77, 32.08], [34.77, 32.07]),
	street(6, 'ענתבי', [34.79, 32.09], [34.79, 32.1]),
	street(7, 'רמבם', [34.79, 32.1], [34.8, 32.1]),
	street(8, 'גאולה', [34.77, 32.07], [34.76, 32.07]),
	street(9, 'גאולה', [34.76, 32.07], [34.75, 32.07])
];

const file: StreetFile = { totalKm: streets.length, streetCount: streets.length, streets };
const lookup = matcher(file);

const play = (...texts: string[]) =>
	texts.reduce((progress, text) => guess(lookup, progress, text).progress, newProgress(true));

test('in hard mode the first street can be any street', () => {
	for (const [text, code] of [
		['דיזנגוף', 1],
		['אלנבי', 3],
		['פרויד', 4]
	] as const)
		expect(play(text).named).toEqual([code]);
});

test('a street that touches a named one is named', () => {
	const result = guess(lookup, play('דיזנגוף'), 'פרישמן');
	expect(result.added).toEqual([2]);
	expect(result.apart).toEqual([]);
	expect(result.progress).toEqual({ named: [1, 2], beaches: [], ended: false, hard: true });
});

test('a right name that does not touch is told apart from a wrong one and does not score', () => {
	const before = play('דיזנגוף');
	const result = guess(lookup, before, 'אלנבי');
	expect(result).toEqual({
		progress: before,
		matched: [],
		added: [],
		apart: [3],
		beaches: { matched: [], added: [] }
	});
	expect(guess(lookup, before, 'אין רחוב כזה').apart).toEqual([]);
	expect(score(file, result.progress)).toEqual(score(file, before));
	expect(play('דיזנגוף', 'אלנבי', 'פרישמן', 'אלנבי').named).toEqual([1, 2, 3]);
});

test('of several streets with one name only those that touch are named', () => {
	const result = guess(lookup, play('דיזנגוף'), 'ענתבי');
	expect(result.added).toEqual([5]);
	expect(result.matched).toEqual([5]);
	expect(result.apart).toEqual([6]);
	expect(guess(lookup, result.progress, 'ענתבי')).toMatchObject({ matched: [5], added: [] });
	expect(play('דיזנגוף', 'ענתבי', 'פרישמן', 'אלנבי', 'ענתבי').named).toEqual([1, 5, 2, 3, 6]);
});

test('a street lit by the guess counts for the other streets of that name', () => {
	expect(play('ענתבי').named).toEqual([5, 6]);
	expect(play('דיזנגוף', 'ענתבי', 'גאולה').named).toEqual([1, 5, 8, 9]);
});

test('a street that no chain of streets joins to the named ones can always be named', () => {
	expect(play('דיזנגוף', 'פרויד').named).toEqual([1, 4]);
	expect(play('פרויד', 'דיזנגוף', 'אלנבי').named).toEqual([4, 1]);
});

test('normal mode and an ended run do not ask whether a street touches', () => {
	const normal = guess(lookup, newProgress(), 'דיזנגוף').progress;
	expect(guess(lookup, normal, 'אלנבי').added).toEqual([3]);
	expect(guess(lookup, reveal(play('דיזנגוף')), 'אלנבי')).toMatchObject({
		matched: [3],
		added: [],
		apart: []
	});
});

const city = unpack(JSON.parse(readFileSync('static/streets.json', 'utf8')));

test('the touching streets of the real city are found in well under a second', () => {
	const start = performance.now();
	const { touching, network } = touchOf(city);
	const took = performance.now() - start;
	console.info(`touching streets of the real city: ${took.toFixed(1)} ms`);
	expect(took).toBeLessThan(500);
	expect(network.size).toBe(city.streetCount);
	expect(touching.get(187)).toContain(96);
	expect(touching.get(96)).toContain(187);
	expect(touching.get(187)).not.toContain(4);
});

const real = matcher(city);
const grow = (from: Progress): Progress => {
	const named = new Set(from.named);
	const to = city.streets
		.filter(({ code }) => !named.has(code))
		.reduce((progress, { he }) => guess(real, progress, he).progress, from);
	return to.named.length === from.named.length ? to : grow(to);
};

test('every street of the real city can be named in hard mode', () => {
	const { progress } = guess(real, newProgress(true), 'דיזנגוף');
	expect(progress.named).toEqual([187]);
	expect(score(city, grow(progress)).percent).toBe(100);
});
