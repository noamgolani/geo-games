import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { guess, matcher, newProgress } from './engine';
import { englishName, guessKeys, hasLatin } from './english';
import fixture from './english-spellings.json';
import { type Street, type StreetFile, unpack } from './streets';

const street = (code: number, he: string, en: string[]): Street => ({
	code,
	he,
	en,
	km: 1,
	lines: []
});

const streets = [
	street(1, 'דיזנגוף', ['MEIR DIZENGOFF']),
	street(2, 'אבן גבירול', ['IBN GVIROL']),
	street(3, 'רוטשילד', ['ROTHSHILD']),
	street(4, 'ההגנה', ["DERECH HA'HAGANA"]),
	street(5, 'חריף אייזיק', ['HARIPH']),
	street(6, 'נחמני', ['NACHMANI']),
	street(7, 'לבנדה', ['LEVANDA']),
	street(8, 'לוינסקי', []),
	street(9, "המלך ג'ורג'", ['HA-MELEKH GEORGE', 'King George']),
	street(10, 'וייל סימון', ['10', 'Veil Simone']),
	street(11, 'הרצל', ['HERZL']),
	street(12, 'רזיאל דוד', ['RAZIEL']),
	street(13, 'בגין מנחם', ['BEGIN MENAHEM']),
	street(14, 'נתיבי איילון', ['AYALON NORTH', 'Ayalon']),
	street(16, 'רבין יצחק', ['YITZHAK RABIN']),
	street(17, 'רובין שלמה', ['RUBIN']),
	street(18, '355', ['355']),
	street(19, 'בן יהודה', ['SIMTAT BEN-YEHODA']),
	street(20, 'אחד העם', ["AHAD HA'AM"]),
	street(21, 'מנדלי מוכר ספרים', ['MENDELI MOKHER SFARI'])
];

const sample: StreetFile = { totalKm: 20, streetCount: 20, streets };
const lookup = matcher(sample);
const named = (text: string) => guess(lookup, newProgress(), text).matched;

test.each([
	['Meir Dizengoff', 1],
	['Dizengoff', 1],
	['Hamelech George', 9],
	['King George', 9],
	['Hagana', 4]
])('%s names the street by its English or its Hebrew name', (text, code) => {
	expect(named(text)).toEqual([code]);
});

test.each([
	['DIZENGOFF', 1],
	['dizengoff', 1],
	['  ibn   gvirol ', 2],
	['ibngvirol', 2],
	['ben-yehuda', 19],
	['Ben Yehuda', 19],
	['benyehuda', 19],
	["Ahad Ha'am", 20],
	['Ahad Haam', 20],
	['ahad ha am', 20],
	['Ha-Hagana', 4],
	['Herzl street', 11],
	['Herzl St.', 11],
	['Rothschild Boulevard', 3],
	['Rothschild blvd', 3],
	['Hagana road', 4]
])('case, spaces, hyphens, apostrophes and type words in %s are ignored', (text, code) => {
	expect(named(text)).toEqual([code]);
});

test.each([
	['hagana', 4],
	['haagana', 4],
	['Dizengof', 1],
	['dizingof', 1],
	['Rothschild', 3],
	['rotshild', 3],
	['Rotschild', 3],
	['Ibn Gabirol', 2],
	['Even Gvirol', 2],
	['Levvanda', 7]
])('the spelling variant %s reaches the same street', (text, code) => {
	expect(named(text)).toEqual([code]);
});

test.each([
	['Harif', 5],
	['Nahmani', 6],
	['Nachmani', 6],
	['Levanda', 7],
	['Levinsky', 8],
	['Levinski', 8]
])('the hard case %s names its street', (text, code) => {
	expect(named(text)).toEqual([code]);
});

test.each([
	['Herzl', 11],
	['Raziel', 12],
	['David Raziel', 12],
	['Rabin', 16],
	['Rubin', 17]
])('%s names only its own street among streets with the same consonants', (text, code) => {
	expect(named(text)).toEqual([code]);
});

test.each([
	['Begin', 13],
	['Menachem Begin', 13],
	['Derech Begin', 13],
	['Gvirol', 2],
	['Mendele Mocher', 21]
])('%s names the street in any word order or by its lead word', (text, code) => {
	expect(named(text)).toEqual([code]);
});

test('Ayalon names the highway', () => {
	expect(named('Ayalon')).toEqual([14]);
	expect(named('Netivei Ayalon')).toEqual([14]);
});

test('a street code stored as an English name does not name the street', () => {
	expect(named('10 st')).toEqual([]);
	expect(named('street 10')).toEqual([]);
	expect(named('Simone Veil')).toEqual([10]);
	expect(named('355 st')).toEqual([18]);
});

test.each([
	'Dizengo',
	'Rothman',
	'Hagan',
	'Menachem',
	'Yitzhak',
	'asdf',
	'street',
	'Herz',
	'Rabun'
])('the near miss %s names nothing', (text) => {
	expect(named(text)).toEqual([]);
});

test.each(['הרזל', 'רוטשילדד'])('the Hebrew guess %s keeps the exact-letter rule', (text) => {
	expect(named(text)).toEqual([]);
});

test('spelling variants share one consonant key, and so do some different names', () => {
	expect(guessKeys('Rothschild Blvd')).toEqual(guessKeys('rotshild'));
	expect(guessKeys('Weizmann')).toEqual(guessKeys('vaitsman'));
	expect(guessKeys('Herzl')).toEqual(guessKeys('Raziel'));
});

const city = unpack(JSON.parse(readFileSync('static/streets.json', 'utf8')));
const cityLookup = matcher(city);
const litInCity = (text: string) => {
	const codes = guess(cityLookup, newProgress(), text).matched;
	return city.streets.filter((one) => codes.includes(one.code)).map((one) => one.he);
};
const missed = (pairs: string[][]) =>
	pairs.filter(([text = '', name = '']) => !litInCity(text).includes(name)).map(([text]) => text);

test('all 133 spellings the matching was tuned on name their street in the real city', () => {
	expect(fixture.spellings).toHaveLength(133);
	expect(missed(fixture.spellings)).toEqual([]);
});

test('all 74 spellings held out of the tuning name their street in the real city', () => {
	expect(fixture.heldOut).toHaveLength(74);
	expect(missed(fixture.heldOut)).toEqual([]);
});

test('of the 52 guesses that should name nothing in the real city, 3 still do', () => {
	expect(fixture.never).toHaveLength(52);
	expect(fixture.never.filter((text) => litInCity(text).length > 0)).toEqual([
		'tel aviv',
		'Yehud',
		'Rothsfeld'
	]);
});

test('of the 35 held-out guesses that should name nothing, 7 still do', () => {
	expect(fixture.heldOutNever).toHaveLength(35);
	expect(fixture.heldOutNever.filter((text) => litInCity(text).length > 0)).toEqual([
		'Kibbutz',
		'Frog',
		'Brod',
		'Paris',
		'Berlin',
		'Rothschil',
		'Eshkolot'
	]);
});

test('no street in the real city is named by its own code', () => {
	const lit = city.streets
		.filter((one) => /[א-ת]/u.test(one.he))
		.filter((one) =>
			[`${one.code}`, `${one.code} st`, `street ${one.code}`].some((text) =>
				guess(cityLookup, newProgress(), text).matched.includes(one.code)
			)
		);
	expect(lit).toEqual([]);
});

test.each(['X str', 'X blv', 'sderoth X', 'kikkar X'])(
	'%s names the same streets as X in the whole real city',
	(form) => {
		const changed = city.streets
			.map((one) => englishName(one))
			.filter((name) => hasLatin(name))
			.filter((name) => litInCity(form.replace('X', name)).join() !== litInCity(name).join());
		expect(changed).toEqual([]);
	}
);

test('Ayalon names only the highway in the real city', () => {
	expect(guess(cityLookup, newProgress(), 'Ayalon').matched).toEqual([2226]);
});

test.each([
	['Perutz', [4896]],
	['Dajani', [3951]],
	['Ben-Yehuda', [25, 252]],
	['BEN-YEHUDA', [25, 252]],
	['Simtat Ben-Yehuda', [25, 252]],
	['SIMTAT BEN-YEHODA', [252]]
])('%s names the streets %j after the spelling corrections', (text, codes) => {
	expect(guess(cityLookup, newProgress(), text).matched).toEqual(codes);
});

test('every English name in the real city names its own street', () => {
	const lost = city.streets.flatMap((one) =>
		one.en
			.filter((name) => /[a-z]/iu.test(name))
			.filter((name) => !guess(cityLookup, newProgress(), name).matched.includes(one.code))
	);
	expect(lost).toEqual([]);
});

test('the English name is the last one in mixed case', () => {
	expect(englishName(street(2, 'ארלוזורוב', ['ARLOZOROV', 'Arlosoroff']))).toBe('Arlosoroff');
	expect(englishName(street(3, 'עדה (מימון)', ['|Ada', 'Ada Maimon']))).toBe('Ada Maimon');
	expect(englishName(street(4, 'שינקין מנחם', ['Sheinkin Menahem', 'Menachem Sheinkin']))).toBe(
		'Menachem Sheinkin'
	);
});

test('with no name in mixed case, the English name is the first one in title case', () => {
	expect(englishName(street(1, 'דיזנגוף', ['MEIR DIZENGOFF']))).toBe('Meir Dizengoff');
	expect(englishName(street(5, 'לוי יוסף גונדר', ['levi yosef']))).toBe('Levi Yosef');
	expect(englishName(street(6, 'אלון יגאל', ["YIG'AL ALLON"]))).toBe("Yig'al Allon");
	expect(englishName(street(7, 'פלד (רופין) רות ד"ר', ['PELED (RUPPIN) RUTH']))).toBe(
		'Peled (Ruppin) Ruth'
	);
	expect(englishName(street(11, 'שפע טל', ['"SHEFA TAL"']))).toBe('"Shefa Tal"');
	expect(englishName(street(8, "ב' בנובמבר", ['2 NOVEMBER']))).toBe('2 November');
	expect(englishName(street(9, '1247', ['1247']))).toBe('1247');
});

test('a street with no English name keeps its Hebrew name', () => {
	expect(englishName(street(10, 'הזית', []))).toBe('הזית');
});
