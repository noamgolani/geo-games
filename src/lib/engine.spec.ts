import { expect, test } from 'vitest';
import sample from './sample-streets.json';
import { guess, loadProgress, newProgress, saveProgress } from './engine';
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

test('saved progress restores the same named streets', () => {
	let progress = newProgress();
	for (const name of ['רוטשילד', 'דיזנגוף']) progress = guess(file, progress, name).progress;
	const restored = loadProgress(file, saveProgress(progress));
	expect(restored).toEqual(progress);
	expect(guess(file, restored, 'אלנבי').progress.named).toEqual([105, 101, 104]);
});

test('saved progress names streets by code', () => {
	const progress = guess(file, newProgress(), 'דיזנגוף').progress;
	expect(JSON.parse(saveProgress(progress))).toEqual({ named: [101] });
});

test('a saved code that is not in the street file is ignored', () => {
	expect(loadProgress(file, '{"named":[101,2226,104]}').named).toEqual([101, 104]);
});

test('saved codes that are not whole street codes, or repeat, are ignored', () => {
	const saved = '{"named":[101,"104",101.5,null,[103],{"code":102},101,103]}';
	expect(loadProgress(file, saved).named).toEqual([101, 103]);
});

test('fields the loader does not know are ignored', () => {
	expect(loadProgress(file, '{"named":[102],"ended":true}').named).toEqual([102]);
});

test('missing, broken or foreign saved progress starts a new game', () => {
	for (const saved of [
		null,
		'',
		'not json',
		'{"named":',
		'null',
		'5',
		'"101"',
		'[101]',
		'{}',
		'{"named":101}'
	])
		expect(loadProgress(file, saved)).toEqual(newProgress());
});

test('saved progress too long to be real starts a new game', () => {
	const saved = JSON.stringify({ named: Array.from({ length: 1_000_000 }, () => 101) });
	expect(loadProgress(file, saved)).toEqual(newProgress());
});
