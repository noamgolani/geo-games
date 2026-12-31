import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { beachesIn, packBeaches, unpackBeaches } from './beaches';
import {
	guess,
	loadProgress,
	matcher,
	newProgress,
	type Progress,
	progressKey,
	saveProgress,
	score
} from './engine';
import { unpack } from './streets';

const read = (name: string) =>
	JSON.parse(readFileSync(new URL(`../../static/${name}`, import.meta.url), 'utf8'));

const file = unpack(read('streets.json'));
const beaches = beachesIn(read('places.json'));
const lookup = matcher(file, beaches);
const streetsOnly = matcher(file);

const beachCode = (he: string) => beaches.find((beach) => beach.he === he)?.code ?? 0;
const streetNames = (codes: number[]) =>
	file.streets.filter((street) => codes.includes(street.code)).map((street) => street.he);
const beachNames = (codes: number[]) =>
	beaches.filter((beach) => codes.includes(beach.code)).map((beach) => beach.he);

const named = (text: string, progress = newProgress()) => {
	const result = guess(lookup, progress, text);
	return { streets: streetNames(result.added), beaches: beachNames(result.beaches.added) };
};

const play = (hard: boolean, ...texts: string[]) =>
	texts.reduce((progress, text) => guess(lookup, progress, text).progress, newProgress(hard));

test('the places file has 21 beaches and 6 other shore places, and the totals count streets only', () => {
	expect(beaches).toHaveLength(27);
	expect(beaches.filter(({ shore }) => shore).map(({ he }) => he)).toEqual([
		'מדרון יפו',
		'נמל יפו',
		'יפו העתיקה',
		'המרינה',
		'נמל תל אביב',
		'שפך הירקון'
	]);
	expect([file.streetCount, file.totalKm]).toEqual([2445, 732.229]);
});

test('the list the page carries as one text comes back whole', () => {
	expect(unpackBeaches(packBeaches(beaches))).toEqual(beaches);
	expect(JSON.stringify(beaches)).not.toContain('|');
});

test.each([
	['בוגרשוב', 'Bograshov', 'בוגרשוב'],
	['פרישמן', 'Frishman', 'פרישמן'],
	['נורדאו', 'Nordau', 'נורדאו'],
	['תל ברוך', 'Tel Baruch', 'תל ברוך'],
	['ירושלים', 'Jerusalem', 'ירושלים'],
	['גורדון', 'Gordon', 'גורדון יהודה ליב'],
	['גאולה', 'Geula', 'גאולה'],
	['טרומפלדור', 'Trumpeldor', 'טרומפלדור']
])('%s, or %s, names the street and the beach, and only the beach as a beach', (he, en, street) => {
	for (const text of [he, en, en.toUpperCase()]) {
		expect(named(text).streets).toContain(street);
		expect(named(text).beaches).toEqual([he]);
	}
	for (const text of [`חוף ${he}`, `${he} חוף`, `${en} beach`, `Beach ${en}`, `${en} BEACH`])
		expect(named(text)).toEqual({ streets: [], beaches: [he] });
});

test('every shore place is named by its own name in both languages, with or without the word', () => {
	const alone = beaches.filter(({ he }) => he !== 'הילטון');
	expect(alone).toHaveLength(26);
	for (const { he, en, other } of alone)
		for (const text of [he, en, `חוף ${he}`, `${en} beach`, ...other])
			expect(named(text).beaches).toEqual([he]);
});

test('the bare Hilton names both Hilton beaches', () => {
	for (const text of ['הילטון', 'חוף הילטון', 'Hilton', 'Hilton beach'])
		expect(named(text)).toEqual({ streets: [], beaches: ['הילטון', 'הילטון הדרומי'] });
});

test.each([
	['הילטון דרום', 'הילטון הדרומי'],
	['South Hilton beach', 'הילטון הדרומי'],
	['דולפינריום', 'הדולפינריום'],
	['Dolfinarium', 'הדולפינריום'],
	['מרינה', 'המרינה'],
	['חוף הכלבים', 'הכלבים'],
	['Dog beach', 'הכלבים'],
	['Tel Raqit', 'תל רקית'],
	['Jaffa Port', 'נמל יפו'],
	['Yarkon Mouth', 'שפך הירקון']
])('%s names the shore place %s and no street', (text, he) => {
	expect(named(text)).toEqual({ streets: [], beaches: [he] });
});

test.each(['נמל יפו', 'נמל תל אביב'])('%s, bare, names the street and the port', (he) => {
	expect(named(he)).toEqual({ streets: [he], beaches: [he] });
	expect(named(`רחוב ${he}`)).toEqual({ streets: [he], beaches: [] });
});

test('both municipal spellings of Reading, and the English, name the street and the beach', () => {
	for (const text of ['רדינג', 'רידינג', 'Reading'])
		expect(named(text)).toEqual({ streets: ['רדינג'], beaches: ['רידינג'] });
	expect(named('חוף רידינג')).toEqual({ streets: [], beaches: ['רידינג'] });
	expect(named('רחוב רידינג')).toEqual({ streets: ['רדינג'], beaches: [] });
});

test('the bare HaTzuk names both HaTzuk beaches', () => {
	for (const text of ['הצוק', 'חוף הצוק', 'HaTzuk', 'Ha-Tzuk beach', 'hatsuk'])
		expect(named(text)).toEqual({ streets: [], beaches: ['הצוק הצפוני', 'הצוק הדרומי'] });
});

test('HaShuk street and the HaTzuk beaches, which sound alike in English, stay apart', () => {
	expect(named('HaShuk')).toEqual({ streets: ['השוק', 'השוק'], beaches: [] });
	expect(named('HaTzuk').streets).toEqual([]);
});

test('a beach name is read like a street name: marks, hyphens, spaces and spelling', () => {
	for (const text of ['צ׳רלס קלור', 'צרלס-קלור', 'חוֹף צ׳רלס קלור', 'Charls Klor'])
		expect(named(text).beaches).toEqual(["צ'רלס קלור"]);
	expect(named('Metsitsim beach').beaches).toEqual(['מציצים']);
});

test('a name typed as a street names no beach', () => {
	for (const text of ['שדרות ירושלים', 'רחוב ירושלים', 'Jerusalem Boulevard'])
		expect(named(text)).toEqual({ streets: ['ירושלים'], beaches: [] });
	expect(named("שד' נורדאו").beaches).toEqual([]);
});

test('the word beach alone, or with a name that is no beach, names nothing', () => {
	for (const text of ['חוף', 'beach', 'חוף דיזנגוף', 'Dizengoff beach', 'חוף אין כזה'])
		expect(named(text)).toEqual({ streets: [], beaches: [] });
});

test('beaches change no street a guess names, and only a beach’s own name finds one', () => {
	const texts = [...new Set(file.streets.flatMap(({ he, en }) => [he, ...en]))];
	const alone = texts.map((text) => guess(streetsOnly, newProgress(), text).matched);
	const both = texts.map((text) => guess(lookup, newProgress(), text));
	expect(both.map(({ matched }) => matched)).toEqual(alone);
	const shared = texts.filter((_, index) => both[index]?.beaches.matched.length);
	expect(shared.toSorted()).toEqual([
		'BOGRASHOV',
		'FRISHMAN',
		"GE'ULA",
		'GORDON',
		'Jerusalem',
		'NORDAU',
		'READING',
		'TEL BARUCH',
		'TRUMPELDOR',
		'בוגרשוב',
		'גאולה',
		'טרומפלדור',
		'ירושלים',
		'נורדאו',
		'נמל יפו',
		'נמל תל אביב',
		'פרישמן',
		'רדינג',
		'תל ברוך'
	]);
}, 15_000);

test('beaches never change the score', () => {
	const progress = play(false, 'דיזנגוף');
	const after = guess(lookup, progress, 'חוף הילטון').progress;
	expect(beachNames(after.beaches)).toEqual(['הילטון', 'הילטון הדרומי']);
	expect(after.named).toBe(progress.named);
	expect(score(file, after)).toEqual(score(file, progress));
});

test('a street named before does not hide its new beach, and the other way round', () => {
	expect(named('פרישמן', play(false, 'רחוב פרישמן'))).toEqual({
		streets: [],
		beaches: ['פרישמן']
	});
	expect(named('פרישמן', play(false, 'חוף פרישמן'))).toEqual({
		streets: ['פרישמן'],
		beaches: []
	});
	const again = guess(lookup, play(false, 'פרישמן'), 'פרישמן');
	expect(again.added).toEqual([]);
	expect(again.beaches).toEqual({ matched: [beachCode('פרישמן')], added: [] });
});

test('in hard mode a beach is always free, unlocks nothing and keeps the first street free', () => {
	const beachFirst = play(true, 'חוף פרישמן');
	expect(beachNames(beachFirst.beaches)).toEqual(['פרישמן']);
	expect(named('אלנבי', beachFirst).streets).toEqual(['אלנבי']);

	const far = play(true, 'אלנבי');
	const result = guess(lookup, far, 'פרישמן');
	expect(result.added).toEqual([]);
	expect(streetNames(result.apart)).toEqual(['פרישמן']);
	expect(beachNames(result.beaches.added)).toEqual(['פרישמן']);
	expect(named('פרישמן', result.progress)).toEqual({ streets: [], beaches: [] });

	const port = guess(lookup, far, 'נמל תל אביב');
	expect(port.added).toEqual([]);
	expect(beachNames(port.beaches.added)).toEqual(['נמל תל אביב']);
	expect(score(file, port.progress)).toEqual(score(file, far));
});

test('each mode saves its own beaches, apart from streets with the same code', () => {
	const saved = new Map<string, string>();
	const keep = (progress: Progress) =>
		saved.set(progressKey(progress.hard), saveProgress(progress));
	const load = (hard: boolean) =>
		loadProgress(file, String(saved.get(progressKey(hard))), hard, beaches);
	const normal = play(false, 'דיזנגוף', 'חוף אביב');
	keep(normal);
	keep(play(true, 'חוף הילטון'));
	expect(load(false)).toEqual(normal);
	expect(streetNames(load(false).named)).toEqual(['דיזנגוף']);
	expect(beachNames(load(false).beaches)).toEqual(['אביב']);
	expect(beachNames(load(true).beaches)).toEqual(['הילטון', 'הילטון הדרומי']);
	keep(newProgress(true));
	expect(load(true).beaches).toEqual([]);
	expect(load(false)).toEqual(normal);
});

test('an old save loads with its streets and no beaches', () => {
	const { named: streets } = play(false, 'דיזנגוף', 'אלנבי');
	expect(
		loadProgress(file, JSON.stringify({ named: streets, ended: true }), false, beaches)
	).toEqual({ named: streets, beaches: [], hard: false });
});

test('a save made when there were 13 beaches keeps every one of them', () => {
	const saved = '{"named":[187,96],"beaches":[13,12,11,10,9,8,7,6,5,4,3,2,1]}';
	const old = loadProgress(file, saved, false, beaches);
	expect(old).toEqual({
		named: [187, 96],
		beaches: [13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1],
		hard: false
	});
	expect(beachNames([5, 13])).toEqual(['הילטון', 'הצוק הדרומי']);
	expect(named('נמל יפו', old).beaches).toEqual(['נמל יפו']);
});

const withoutHilton = beaches.filter((beach) => beach.code !== beachCode('הילטון'));

const refreshed = (saved: string) =>
	loadProgress(file, `{"named":[1],"beaches":${saved}}`, false, withoutHilton);

test('a data refresh keeps the beaches that still exist, and broken beaches lose no street', () => {
	expect(refreshed('[4,5,99,"3",4,null]')).toEqual({
		...newProgress(),
		named: [1],
		beaches: [4],
		unknown: { named: [], beaches: [5, 99] }
	});
	expect(refreshed('"4"')).toEqual({ ...newProgress(), named: [1] });
});
