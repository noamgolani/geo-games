import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import sample from './sample-streets.json';
import { guess, loadProgress, matcher, newProgress, saveProgress, score } from './engine';
import type { StreetFile } from './streets';

const file = sample as StreetFile;
const lookup = matcher(file);

const play = (...texts: string[]) =>
	texts.reduce((progress, text) => guess(lookup, progress, text).progress, newProgress());

test('an exact Hebrew name names that street', () => {
	const result = guess(lookup, newProgress(), 'דיזנגוף');
	expect(result.matched).toEqual([101]);
	expect(result.added).toEqual([101]);
	expect(result.progress.named).toEqual([101]);
});

test.each([
	['spaces', ' בן  יהודה '],
	['no space', 'בןיהודה'],
	['a hyphen', 'בן-יהודה'],
	['a maqaf', 'בן־יהודה'],
	['an en dash', 'בן–יהודה']
])('%s between words still name the street', (_, text) => {
	expect(guess(lookup, newProgress(), text).matched).toContain(102);
});

test.each([
	['the stored apostrophe', "ז'בוטינסקי", 108],
	['a geresh', 'ז׳בוטינסקי', 108],
	['a curly apostrophe', 'ז’בוטינסקי', 108],
	['no geresh', 'זבוטינסקי', 108],
	['the stored quote', 'רמב"ם', 109],
	['gershayim', 'רמב״ם', 109],
	['curly quotes', 'רמב”ם', 109],
	['no gershayim', 'רמבם', 109],
	['niqqud', 'דִּיזֶנְגּוֹף', 101]
])('%s is ignored', (_, text, code) => {
	expect(guess(lookup, newProgress(), text).matched).toEqual([code]);
});

test.each([
	['שדרות רוטשילד', 105],
	["שד' רוטשילד", 105],
	['שד׳ רוטשילד', 105],
	['רחוב דיזנגוף', 101],
	["רח' דיזנגוף", 101],
	['דרך אלנבי', 104],
	['סמטת אלנבי', 104],
	["סמ' אלנבי", 104],
	['כיכר אלנבי', 104]
])('the type word in %s is ignored', (text, code) => {
	expect(guess(lookup, newProgress(), text).matched).toEqual([code]);
});

test('a type word alone names nothing', () => {
	expect(guess(lookup, newProgress(), 'רחוב').matched).toEqual([]);
});

test.each(['דיזנגף', 'דיזנגופף', 'דיזנגוך', 'דיזנ'])(
	'a wrong or missing letter in %s names nothing',
	(text) => {
		expect(guess(lookup, newProgress(), text).matched).toEqual([]);
	}
);

test('the digits of a numbered street name it', () => {
	expect(guess(lookup, newProgress(), '355').matched).toEqual([107]);
	expect(guess(lookup, newProgress(), 'רחוב 355').matched).toEqual([107]);
});

test('a name shared by several streets names and counts all of them', () => {
	const result = guess(lookup, newProgress(), 'בן יהודה');
	expect(result.matched).toEqual([102, 106]);
	expect(result.added).toEqual([102, 106]);
	expect(result.progress.named).toHaveLength(2);
});

test('a name that matches nothing changes nothing', () => {
	const before = play('אלנבי');
	const result = guess(lookup, before, 'אין רחוב כזה');
	expect(result.matched).toEqual([]);
	expect(result.added).toEqual([]);
	expect(result.progress).toEqual(before);
});

test('an empty guess names nothing', () => {
	expect(guess(lookup, newProgress(), '  ').matched).toEqual([]);
});

test('each named street raises the count by one', () => {
	expect(play('דיזנגוף', 'אלנבי', 'רוטשילד').named).toHaveLength(3);
});

test('naming a street again matches it but adds nothing', () => {
	const once = play('אלנבי');
	const twice = guess(lookup, once, 'רחוב אלנבי');
	expect(twice.matched).toEqual([104]);
	expect(twice.added).toEqual([]);
	expect(twice.progress).toEqual(once);
});

test('a new game scores nothing out of every scored street', () => {
	expect(score(file, newProgress())).toEqual({ km: 0, percent: 0, named: 0, total: 8 });
});

test('each guess adds its street to kilometres, percent and count', () => {
	const first = score(file, play('דיזנגוף'));
	expect(first.km).toBeCloseTo(2.3);
	expect(first.percent).toBeCloseTo((2.3 / 12.3) * 100);
	expect(first.named).toBe(1);
	const second = score(file, play('דיזנגוף', 'אלנבי', 'דיזנגוף'));
	expect(second.km).toBeCloseTo(3.8);
	expect(second.percent).toBeCloseTo((3.8 / 12.3) * 100);
	expect(second.named).toBe(2);
	expect(second.total).toBe(8);
});

test('an unscored street lights up but scores nothing', () => {
	const progress = play('בן יהודה');
	expect(progress.named).toEqual([102, 106]);
	const result = score(file, progress);
	expect(result.km).toBeCloseTo(2.3);
	expect(result.named).toBe(1);
});

test('naming every scored street is exactly 100 percent', () => {
	const result = score(
		file,
		play('דיזנגוף', 'בן יהודה', 'אבן גבירול', 'אלנבי', 'רוטשילד', '355', "ז'בוטינסקי", 'רמב"ם')
	);
	expect(result.percent).toBe(100);
	expect(result.named).toBe(8);
	expect(result.km).toBeCloseTo(12.3);
});

const city: StreetFile = JSON.parse(readFileSync('static/streets.json', 'utf8'));

test('the real street file adds up to its own totals', () => {
	const result = score(city, { named: city.streets.map((street) => street.code) });
	expect(result.named).toBe(city.streetCount);
	expect(result.km).toBeCloseTo(city.totalKm, 2);
	expect(result.percent).toBe(100);
});

test('the real city with its shortest street missing stays under 100 percent', () => {
	const shortest = city.streets
		.filter((street) => !street.unscored)
		.toSorted((a, b) => a.km - b.km)[0];
	const named = city.streets.filter((street) => street !== shortest).map((street) => street.code);
	const result = score(city, { named });
	expect(result.named).toBe(city.streetCount - 1);
	expect(result.percent).toBeLessThan(100);
});

test('saved progress restores the same named streets', () => {
	let progress = newProgress();
	for (const name of ['רוטשילד', 'דיזנגוף']) progress = guess(lookup, progress, name).progress;
	const restored = loadProgress(file, saveProgress(progress));
	expect(restored).toEqual(progress);
	expect(guess(lookup, restored, 'אלנבי').progress.named).toEqual([105, 101, 104]);
});

test('saved progress names streets by code', () => {
	const progress = guess(lookup, newProgress(), 'דיזנגוף').progress;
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
