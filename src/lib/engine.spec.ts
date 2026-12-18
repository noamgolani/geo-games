import { expect, test } from 'vitest';
import sample from './sample-streets.json';
import { guess, newProgress } from './engine';
import type { StreetFile } from './streets';

const file = sample as StreetFile;

test('an exact Hebrew name names that street', () => {
	const result = guess(file, newProgress(), 'דיזנגוף');
	expect(result.matched).toEqual([101]);
	expect(result.progress.named).toEqual([101]);
});

test('a name that matches nothing changes nothing', () => {
	const before = guess(file, newProgress(), 'אלנבי').progress;
	const result = guess(file, before, 'אין רחוב כזה');
	expect(result.matched).toEqual([]);
	expect(result.progress).toEqual(before);
});

test('each named street raises the count by one', () => {
	let progress = newProgress();
	for (const name of ['דיזנגוף', 'אלנבי', 'רוטשילד'])
		progress = guess(file, progress, name).progress;
	expect(progress.named).toHaveLength(3);
});

test('naming the same street twice counts it once', () => {
	const once = guess(file, newProgress(), 'אלנבי').progress;
	const twice = guess(file, once, 'אלנבי');
	expect(twice.matched).toEqual([104]);
	expect(twice.progress.named).toEqual([104]);
});

test('proof: deliberately failing', () => {
	expect(1).toBe(2);
});
