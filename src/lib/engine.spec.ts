import { expect, test } from 'vitest';
import sample from './sample-streets.json';
import { guess, matcher, newProgress } from './engine';
import type { StreetFile } from './streets';

const lookup = matcher(sample as StreetFile);

const named = (...texts: string[]) =>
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
	const before = named('אלנבי');
	const result = guess(lookup, before, 'אין רחוב כזה');
	expect(result.matched).toEqual([]);
	expect(result.added).toEqual([]);
	expect(result.progress).toEqual(before);
});

test('an empty guess names nothing', () => {
	expect(guess(lookup, newProgress(), '  ').matched).toEqual([]);
});

test('each named street raises the count by one', () => {
	expect(named('דיזנגוף', 'אלנבי', 'רוטשילד').named).toHaveLength(3);
});

test('naming a street again matches it but adds nothing', () => {
	const once = named('אלנבי');
	const twice = guess(lookup, once, 'רחוב אלנבי');
	expect(twice.matched).toEqual([104]);
	expect(twice.added).toEqual([]);
	expect(twice.progress).toEqual(once);
});
