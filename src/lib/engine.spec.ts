import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import sample from './sample-streets.json';
import { guess, loadProgress, newProgress, reveal, saveProgress, score } from './engine';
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

const play = (...names: string[]) =>
	names.reduce((progress, name) => guess(file, progress, name).progress, newProgress());

test('a new game scores nothing out of every scored street', () => {
	expect(score(file, newProgress())).toEqual({ km: 0, percent: 0, named: 0, total: 5 });
});

test('each guess adds its street to kilometres, percent and count', () => {
	const first = score(file, play('דיזנגוף'));
	expect(first.km).toBeCloseTo(2.3);
	expect(first.percent).toBeCloseTo((2.3 / 10.4) * 100);
	expect(first.named).toBe(1);
	const second = score(file, play('דיזנגוף', 'אלנבי', 'דיזנגוף'));
	expect(second.km).toBeCloseTo(3.8);
	expect(second.percent).toBeCloseTo((3.8 / 10.4) * 100);
	expect(second.named).toBe(2);
	expect(second.total).toBe(5);
});

test('an unscored street lights up but scores nothing', () => {
	const progress = play('בן יהודה');
	expect(progress.named).toEqual([102, 106]);
	const result = score(file, progress);
	expect(result.km).toBeCloseTo(2.3);
	expect(result.named).toBe(1);
});

test('naming every scored street is exactly 100 percent', () => {
	const result = score(file, play('דיזנגוף', 'בן יהודה', 'אבן גבירול', 'אלנבי', 'רוטשילד'));
	expect(result.percent).toBe(100);
	expect(result.named).toBe(5);
	expect(result.km).toBeCloseTo(10.4);
});

const city: StreetFile = JSON.parse(readFileSync('static/streets.json', 'utf8'));

test('the real street file adds up to its own totals', () => {
	const result = score(city, { named: city.streets.map((street) => street.code), ended: false });
	expect(result.named).toBe(city.streetCount);
	expect(result.km).toBeCloseTo(city.totalKm, 2);
	expect(result.percent).toBe(100);
});

test('the real city with its shortest street missing stays under 100 percent', () => {
	const shortest = city.streets
		.filter((street) => !street.unscored)
		.toSorted((a, b) => a.km - b.km)[0];
	const named = city.streets.filter((street) => street !== shortest).map((street) => street.code);
	const result = score(city, { named, ended: false });
	expect(result.named).toBe(city.streetCount - 1);
	expect(result.percent).toBeLessThan(100);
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
	expect(JSON.parse(saveProgress(progress))).toEqual({ named: [101], ended: false });
});

test('a saved code that is not in the street file is ignored', () => {
	expect(loadProgress(file, '{"named":[101,2226,104]}').named).toEqual([101, 104]);
});

test('saved codes that are not whole street codes, or repeat, are ignored', () => {
	const saved = '{"named":[101,"104",101.5,null,[103],{"code":102},101,103]}';
	expect(loadProgress(file, saved).named).toEqual([101, 103]);
});

test('fields the loader does not know are ignored', () => {
	expect(loadProgress(file, '{"named":[102],"ended":false,"hints":3}')).toEqual({
		named: [102],
		ended: false
	});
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

test('a reveal ends the run and keeps the named streets', () => {
	const ended = reveal(play('דיזנגוף', 'אלנבי'));
	expect(ended).toEqual({ named: [101, 104], ended: true });
});

test('a guess after the reveal matches but changes neither progress nor score', () => {
	const ended = reveal(play('דיזנגוף'));
	const result = guess(file, ended, 'אלנבי');
	expect(result.matched).toEqual([104]);
	expect(result.progress).toEqual(ended);
	expect(score(file, result.progress)).toEqual(score(file, ended));
});

test('an ended run is still ended after saving and loading, with the same score', () => {
	const ended = reveal(play('דיזנגוף', 'רוטשילד'));
	const restored = loadProgress(file, saveProgress(ended));
	expect(restored).toEqual(ended);
	expect(score(file, restored)).toEqual(score(file, ended));
});

test('progress saved before runs could end loads as not ended', () => {
	expect(loadProgress(file, '{"named":[101,104]}')).toEqual({ named: [101, 104], ended: false });
});

test('only a saved ended of exactly true ends the run', () => {
	for (const ended of ['"true"', '1', 'null', '{}', '[true]'])
		expect(loadProgress(file, `{"named":[101],"ended":${ended}}`).ended).toBe(false);
});

test('starting over after a reveal clears named streets, score and the end', () => {
	const ended = reveal(play('דיזנגוף', 'אלנבי'));
	expect(loadProgress(file, saveProgress(ended)).ended).toBe(true);
	const fresh = newProgress();
	expect(fresh).toEqual({ named: [], ended: false });
	expect(score(file, fresh)).toEqual({ km: 0, percent: 0, named: 0, total: 5 });
	expect(guess(file, fresh, 'אלנבי').progress).toEqual({ named: [104], ended: false });
});
