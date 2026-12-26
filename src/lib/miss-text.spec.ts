import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { missText } from './miss-text.ts';
import { unpack } from './streets.ts';

const file = unpack(JSON.parse(readFileSync('static/streets.json', 'utf8')));

test('a guess is stored in one plain form, however it was typed', () => {
	expect(missText('  דִּיזֶנְגּוֹף!  ')).toBe('דיזנגוף');
	expect(missText('ז\'בוטינסקי, רמב"ם')).toBe('זבוטינסקי רמבם');
	expect(missText('King  GEORGE St.')).toBe('king george st');
	expect(missText('Ｋｉｎｇ Géorge')).toBe('king george');
	expect(missText('king george st')).toBe('king george st');
});

test('an email address or a link is dropped, in full-width letters too', () => {
	for (const typed of [
		'dana@example.com',
		'dana @ example',
		'dana＠example.com',
		'dana﹫example.com',
		'https://example.com',
		'http：／／example',
		'www.example.com',
		'WWW.example',
		'ｗｗｗ．example'
	])
		expect(missText(typed)).toBeUndefined();
});

test('more than four digits are dropped, whatever separates them', () => {
	for (const typed of [
		'0521234567',
		'052-123-4567',
		'+972 (52) 123.4567',
		'0 5 2 1 2',
		'דנה 05 212',
		'１２３４５',
		'0５2１2',
		'٠٥٢١٢',
		'①②③④⑤',
		'𝟎𝟓𝟐𝟏𝟐'
	])
		expect(missText(typed)).toBeUndefined();
	expect(missText('רחוב 1234')).toBe('רחוב 1234');
	expect(missText('1-2-3-4')).toBe('1 2 3 4');
});

test('a text outside 2 to 40 characters is dropped, never shortened', () => {
	expect(missText('א')).toBeUndefined();
	expect(missText('אב')).toBe('אב');
	expect(missText('א'.repeat(40))).toBe('א'.repeat(40));
	expect(missText('א'.repeat(41))).toBeUndefined();
	expect(missText(`אב${' '.repeat(78)}`)).toBe('אב');
	expect(missText(`אב${' '.repeat(79)}`)).toBeUndefined();
	expect(missText('ﷺ'.repeat(80))).toBeUndefined();
});

test('other alphabets, markup and control characters are dropped', () => {
	for (const typed of ['улица', 'شارع', 'a<b>', 'a\u200Bb', 'a\u0000b', 'a=b', '😀😀', '', '  '])
		expect(missText(typed)).toBeUndefined();
});

test('the filter lets every street name in the data through, except two odd spellings', () => {
	const dropped = file.streets
		.flatMap((street) => street.en.concat(street.he))
		.filter((name) => missText(name) === undefined);
	expect(new Set(dropped)).toEqual(new Set(['3813 וולובלסקי 2', '|Ada']));
});
