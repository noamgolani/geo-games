import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { beachesIn } from './beaches';
import {
	guess,
	loadProgress,
	matcher,
	newProgress,
	type Progress,
	progressKey,
	reveal,
	saveProgress,
	score
} from './engine';
import type { StreetFile } from './streets';

const read = (name: string) =>
	JSON.parse(readFileSync(new URL(`../../static/${name}`, import.meta.url), 'utf8'));

const file: StreetFile = read('streets.json');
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

test('the places file has 13 beaches and the totals count streets only', () => {
	expect(beaches).toHaveLength(13);
	expect([file.streetCount, file.totalKm]).toEqual([2445, 732.229]);
});

test.each([
	['בוגרשוב', 'Bograshov', 'בוגרשוב'],
	['פרישמן', 'Frishman', 'פרישמן'],
	['נורדאו', 'Nordau', 'נורדאו'],
	['תל ברוך', 'Tel Baruch', 'תל ברוך'],
	['ירושלים', 'Jerusalem', 'ירושלים'],
	['גורדון', 'Gordon', 'גורדון יהודה ליב']
])('%s, or %s, names the street and the beach, and only the beach as a beach', (he, en, street) => {
	for (const text of [he, en, en.toUpperCase()]) {
		expect(named(text).streets).toContain(street);
		expect(named(text).beaches).toEqual([he]);
	}
	for (const text of [`חוף ${he}`, `${he} חוף`, `${en} beach`, `Beach ${en}`, `${en} BEACH`])
		expect(named(text)).toEqual({ streets: [], beaches: [he] });
});

test('every beach is named by its own name in both languages, with or without the word', () => {
	for (const { he, en } of beaches)
		for (const text of [he, en, `חוף ${he}`, `${en} beach`])
			expect(named(text).beaches).toEqual([he]);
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
	const texts = file.streets.flatMap(({ he, en }) => [he, ...en]);
	const alone = texts.map((text) => guess(streetsOnly, newProgress(), text).matched);
	expect(texts.map((text) => guess(lookup, newProgress(), text).matched)).toEqual(alone);
	const shared = texts.filter(
		(text) => guess(lookup, newProgress(), text).beaches.matched.length > 0
	);
	expect([...new Set(shared)].toSorted()).toEqual([
		'BOGRASHOV',
		'FRISHMAN',
		'GORDON',
		'Jerusalem',
		'NORDAU',
		'TEL BARUCH',
		'בוגרשוב',
		'ירושלים',
		'נורדאו',
		'פרישמן',
		'תל ברוך'
	]);
});

test('beaches never change the score', () => {
	const progress = play(false, 'דיזנגוף');
	const after = guess(lookup, progress, 'חוף הילטון').progress;
	expect(beachNames(after.beaches)).toEqual(['הילטון']);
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
});

test('after the reveal no beach can be named', () => {
	const ended = reveal(play(false, 'חוף הילטון'));
	const result = guess(lookup, ended, 'חוף פרישמן');
	expect(result.progress).toEqual(ended);
	expect(result.beaches).toEqual({ matched: [beachCode('פרישמן')], added: [] });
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
	expect(beachNames(load(true).beaches)).toEqual(['הילטון']);
	keep(newProgress(true));
	expect(load(true).beaches).toEqual([]);
	expect(load(false)).toEqual(normal);
});

test('an old save loads with its streets and no beaches', () => {
	const { named: streets } = play(false, 'דיזנגוף', 'אלנבי');
	expect(
		loadProgress(file, JSON.stringify({ named: streets, ended: true }), false, beaches)
	).toEqual({ named: streets, beaches: [], ended: true, hard: false });
});

const withoutHilton = beaches.filter((beach) => beach.code !== beachCode('הילטון'));

const refreshed = (saved: string) =>
	loadProgress(file, `{"named":[1],"beaches":${saved}}`, false, withoutHilton);

test('a data refresh keeps the beaches that still exist, and broken beaches lose no street', () => {
	expect(refreshed('[4,5,99,"3",4,null]')).toEqual({
		...newProgress(),
		named: [1],
		beaches: [4]
	});
	expect(refreshed('"4"')).toEqual({ ...newProgress(), named: [1] });
});
