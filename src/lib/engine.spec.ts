import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import sample from './sample-streets.json';
import { guess, matcher, newProgress, score } from './engine';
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
	expect(score(file, newProgress())).toEqual({ km: 0, percent: 0, named: 0, total: 15 });
});

test('each guess adds its street to kilometres, percent and count', () => {
	const first = score(file, play('דיזנגוף'));
	expect(first.km).toBeCloseTo(2.3);
	expect(first.percent).toBeCloseTo((2.3 / 17.8) * 100);
	expect(first.named).toBe(1);
	const second = score(file, play('דיזנגוף', 'אלנבי', 'דיזנגוף'));
	expect(second.km).toBeCloseTo(3.8);
	expect(second.percent).toBeCloseTo((3.8 / 17.8) * 100);
	expect(second.named).toBe(2);
	expect(second.total).toBe(15);
});

test('naming every scored street is exactly 100 percent', () => {
	const result = score(
		file,
		play(
			'דיזנגוף',
			'בן יהודה',
			'אבן גבירול',
			'אלנבי',
			'רוטשילד',
			'355',
			"ז'בוטינסקי",
			'רמב"ם',
			'בגין',
			'שטרן',
			'איילון',
			'ונציה',
			'בן גוריון',
			'דוד המלך',
			'ילין'
		)
	);
	expect(result.percent).toBe(100);
	expect(result.named).toBe(15);
	expect(result.km).toBeCloseTo(17.8);
});

test.each(['בגין מנחם', 'מנחם בגין', 'דרך בגין', 'בגין'])(
	'%s names the street stored surname first',
	(text) => {
		expect(guess(lookup, newProgress(), text).matched).toEqual([110]);
	}
);

test.each(['דוד בן גוריון', 'בן גוריון דוד', 'בן גוריון', 'גוריון'])(
	'%s names the street in any word order or by its surname',
	(text) => {
		expect(guess(lookup, newProgress(), text).matched).toEqual([115]);
	}
);

test.each(['שטרן אברהם (יאיר)', 'יאיר שטרן', 'אברהם שטרן', 'שטרן'])(
	'%s names the street with or without its bracketed nickname',
	(text) => {
		expect(guess(lookup, newProgress(), text).matched).toEqual([111]);
	}
);

test('a name whose first word is generic is named by its next word', () => {
	expect(guess(lookup, newProgress(), 'איילון').matched).toEqual([112]);
	expect(guess(lookup, newProgress(), 'ונציה').matched).toEqual([114]);
});

test.each(['בן', 'קהילת', 'דוד', 'מנחם', 'יאיר', 'אברהם', 'המלך'])(
	'the common word %s alone names nothing',
	(text) => {
		expect(guess(lookup, newProgress(), text).matched).toEqual([]);
	}
);

test.each(['בגן', 'בגינ', 'מנחם בגן', 'שטר'])('a wrong letter in %s names nothing', (text) => {
	expect(guess(lookup, newProgress(), text).matched).toEqual([]);
});

const city: StreetFile = JSON.parse(readFileSync('static/streets.json', 'utf8'));

test('the real street file adds up to its own totals', () => {
	const result = score(city, {
		named: city.streets.map((street) => street.code),
		beaches: [],
		ended: false,
		hard: false
	});
	expect(result.named).toBe(city.streetCount);
	expect(result.km).toBeCloseTo(city.totalKm, 2);
	expect(result.percent).toBe(100);
});

test('the real city with its shortest street missing stays under 100 percent', () => {
	const shortest = city.streets.toSorted((a, b) => a.km - b.km)[0];
	const named = city.streets.filter((street) => street !== shortest).map((street) => street.code);
	const result = score(city, { named, beaches: [], ended: false, hard: false });
	expect(result.named).toBe(city.streetCount - 1);
	expect(result.percent).toBeLessThan(100);
});

const cityLookup = matcher(city);

const cityNames = (text: string) => {
	const names = new Map(city.streets.map((street) => [street.code, street.he]));
	return guess(cityLookup, newProgress(), text).matched.map((code) => names.get(code));
};

test('a name shared by several streets names and counts all of them', () => {
	const result = guess(cityLookup, newProgress(), 'ענתבי');
	expect(result.matched).toEqual([395, 3532]);
	expect(result.added).toEqual([395, 3532]);
	expect(score(city, result.progress).named).toBe(2);
});

test('every street in the real file is named by its stored name', () => {
	const missed = city.streets.filter(
		(street) => !guess(cityLookup, newProgress(), street.he).matched.includes(street.code)
	);
	expect(missed).toEqual([]);
});

test('no single word lights more than three different names in the real city', () => {
	const words = new Set(city.streets.flatMap((street) => street.he.split(/[\s()-]+/u)));
	const crowds = [...words].filter((word) => new Set(cityNames(word)).size > 3);
	expect(crowds).toEqual([]);
});

test('well-known surnames name their streets in the real city', () => {
	expect(cityNames('בגין')).toEqual(['בגין מנחם']);
	expect(cityNames('נמיר')).toContain('נמיר מרדכי');
	expect(cityNames('איילון')).toEqual(['נתיבי איילון']);
});

test.each(['בן', 'בית', 'קהילת', 'הר', 'תל', 'דוד', 'ישראל'])(
	'the common word %s alone names nothing in the real city',
	(text) => {
		expect(cityNames(text)).toEqual([]);
	}
);

test.each([
	['23 יורדי הסירה', 205],
	['כג יורדי הסירה', 205],
	['2 בנובמבר', 403],
	['ב בנובמבר', 403],
	['לאן 1', 417],
	['לאן 2', 352],
	['מסילה 1', 418],
	['מסילה 2', 420],
	['5 באייר', 567],
	["ה' באייר", 567],
	['גבעת 28', 3625],
	['גבעת כח', 3625],
	["קינג ג'ורג'", 406],
	['גורג קינג', 406],
	['נתיבי אילון', 2226]
])('the other Hebrew name %s names only its street', (text, code) => {
	expect(guess(cityLookup, newProgress(), text).matched).toEqual([code]);
});

test('a bare number names only the street whose whole name is that number', () => {
	const wrong = Array.from({ length: 10_000 }, (_, number) => String(number)).filter((text) =>
		cityNames(text).some((name) => name !== text)
	);
	expect(wrong).toEqual([]);
	expect(cityNames('1019')).toEqual(['1019']);
});

test('only the whole other name counts, not a part of it', () => {
	expect(['קינג', '28', '5'].flatMap((text) => cityNames(text))).toEqual([]);
});

test('the other Hebrew names change no guess made from a stored name', () => {
	const plain: StreetFile = structuredClone(city);
	for (const street of plain.streets) delete street.heAlt;
	const names = city.streets.map((street) => street.he);
	const stored = new Set([...names, ...names.flatMap((name) => name.split(/[\s()-]+/u))]);
	const answers = (known: ReturnType<typeof matcher>) =>
		Array.from(stored, (text) => [text, guess(known, newProgress(), text).matched]);
	expect(answers(cityLookup)).toEqual(answers(matcher(plain)));
});

test.each([
	['ולפסון', 'וולפסון'],
	['מסילת ולפסון', 'מסילת וולפסון'],
	['לווינסקי', 'לוינסקי'],
	['שיינקין', 'שינקין'],
	['שיינקין מנחם', 'שינקין מנחם'],
	['ארלוזרוב', 'ארלוזורוב'],
	['וייצמן', 'ויצמן'],
	['איינשטיין', 'אינשטיין']
])('the spelling %s names exactly the streets that %s names', (spelling, stored) => {
	const { matched } = guess(cityLookup, newProgress(), stored);
	expect(matched.length).toBeGreaterThan(0);
	expect(guess(cityLookup, newProgress(), spelling).matched).toEqual(matched);
});
