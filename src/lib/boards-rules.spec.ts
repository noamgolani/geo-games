import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { cityTotals, nicknameOf, plainName } from './boards-rules';
import { unpack } from './engine';

test('a nickname in Hebrew, English or both is accepted, after full-width letters and spaces are put right', () => {
	const accepted = {
		נועה: 'נועה',
		'  Dana   Levi ': 'Dana Levi',
		'Dana דנה 1234': 'Dana דנה 1234',
		"ג'וני-O'Neil": "ג'וני-O'Neil",
		'ג׳וני צה״ל': 'ג׳וני צה״ל',
		'O’Neil': "O'Neil",
		Ｄａｎａ１: 'Dana1',
		'Dana\u00A0Levi': 'Dana Levi',
		[`${'a'.repeat(20)} `]: 'a'.repeat(20)
	};
	expect(Object.keys(accepted).map((typed) => nicknameOf(typed))).toEqual(Object.values(accepted));
});

test('every other nickname is refused', () => {
	const refused = [
		'',
		'   ',
		'1234',
		"-'",
		'a12345',
		'a１２３４５',
		'a'.repeat(21),
		'Dana😀',
		'נוֹעה',
		'\u05D0\u05B8',
		'\uFB2A',
		'Da\u200Bna',
		'Da\u00ADna',
		'\u202EDana',
		'\u200FDana',
		'\u2067Dana',
		'Dana\n',
		'‘Dana',
		'’’’',
		'Dana\tLevi',
		'José',
		'Дана',
		'دانا',
		'Dana١',
		'dana@example',
		'a.b',
		'<b>'
	];
	expect(refused.filter((typed) => nicknameOf(typed) !== undefined)).toEqual([]);
});

test('nicknames are compared without case, spaces and punctuation', () => {
	expect(['Dana Levi', "dana-levi'", 'DANALEVI'].map((name) => plainName(name))).toEqual([
		'danalevi',
		'danalevi',
		'danalevi'
	]);
	expect(plainName('צה״ל 1')).toBe('צהל1');
});

test('the most a score can be is the size of the city in the street file', () => {
	const { streetCount, totalKm } = unpack(JSON.parse(readFileSync('static/streets.json', 'utf8')));
	expect(cityTotals).toEqual({ streets: streetCount, metres: Math.round(totalKm * 1000) });
});
