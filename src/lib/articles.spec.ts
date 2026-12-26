import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { notArticles } from './articles';
import { beachesIn } from './beaches';
import { guess, matcher, newProgress } from './engine';
import { clean, hebrew } from './names';
import { unpack } from './streets';

const city = unpack(JSON.parse(readFileSync('static/streets.json', 'utf8')));
const beaches = beachesIn(JSON.parse(readFileSync('static/places.json', 'utf8')));
const lookup = matcher(city, beaches);
const without = { ...lookup, articles: () => new Map<string, Set<string>>() };
const onlyWithout = {
	...lookup,
	articles: () => {
		throw new Error('the article lookup was used');
	}
};

const answer = (known: typeof lookup, text: string) => {
	const { matched, beaches: sand } = guess(known, newProgress(), text);
	return { streets: matched, beaches: sand.matched };
};
const isNamed = (known: typeof lookup, text: string) => {
	const { streets, beaches: sand } = answer(known, text);
	return streets.length + sand.length > 0;
};
const heOf = new Map(city.streets.map(({ code, he }) => [code, he]));
const namesOf = (known: typeof lookup, text: string) => [
	...new Set(answer(known, text).streets.map((code) => heOf.get(code)))
];

const wordsOf = (text: string) => [text, ...text.split(/[\s()-]+/u)];
const guesses = [
	...new Set([
		...city.streets.flatMap(({ he, heAlt = [], en }) => [
			...wordsOf(he),
			...heAlt,
			...en,
			...en.flatMap((name) => name.split(/[\s-]+/u))
		]),
		...beaches.flatMap(({ he, en }) => wordsOf(he).concat(`חוף ${he}`, wordsOf(en), `${en} beach`)),
		...lookup.hebrew.full.keys(),
		...lookup.hebrew.partial.keys()
	])
];
const loud = guesses.filter((text) => isNamed(without, text));

const onlyByArticle = ({ text }: { text: string }) =>
	isNamed(lookup, text) && !isNamed(without, text);

const heWords = new Set(
	[...city.streets.flatMap(({ he, heAlt = [] }) => [he, ...heAlt]), ...beaches.map(({ he }) => he)]
		.flatMap((name) => hebrew(name).words)
		.filter((word) => word.startsWith('ה'))
);

const dropped = city.streets.flatMap(({ he, heAlt = [] }) =>
	[he, ...heAlt].flatMap((name) => {
		const words = clean(name);
		return words.flatMap((word, at) =>
			word.startsWith('ה') && word.length > 1
				? [{ he, word, text: words.with(at, word.slice(1)).join(' ') }]
				: []
		);
	})
);
const articles = dropped.filter(({ word }) => !notArticles.has(word));

test('every word that begins with ה has been judged', () => {
	expect([...notArticles].filter((word) => !heWords.has(word))).toEqual([]);
	expect(heWords.size - notArticles.size).toBe(334);
});

test('every guess that names something names the same without the article lookup', () => {
	expect(guesses.length).toBeGreaterThan(13_600);
	expect(loud.length).toBeGreaterThan(12_000);
	expect(loud.map((text) => answer(onlyWithout, text))).toEqual(
		loud.map((text) => answer(without, text))
	);
});

test('a name without its article names its street or nothing, and never another', () => {
	const silent = articles.filter(({ text }) => !isNamed(without, text));
	const lost = silent.filter(({ text }) => !isNamed(lookup, text));
	expect(silent.length).toBeGreaterThan(300);
	expect(lost.map(({ text }) => text).toSorted()).toEqual(
		['חיל', 'כרם', 'מלאכה', 'צבי', 'קרן', 'רימון', 'שלום'].toSorted()
	);
	expect(
		silent.filter(({ he, text }) => namesOf(lookup, text).some((name) => name !== he))
	).toEqual([]);
});

test('a ה that belongs to the word is never left out', () => {
	const words = dropped.filter(({ word }) => notArticles.has(word));
	expect(words.filter((one) => onlyByArticle(one))).toEqual([]);
});

test.each([
	'קשת',
	'מרד',
	'צפירה',
	'שרון',
	'יסוד',
	'אגוז',
	'דואר',
	'מגן',
	'גלבוע',
	'זמיר',
	'סנה',
	'נרקיס'
])('%s still names only the other street it names today', (text) => {
	expect(isNamed(without, text)).toBe(true);
	expect(answer(lookup, text)).toEqual(answer(without, text));
	expect(namesOf(lookup, text)).not.toContain(`ה${text}`);
});

test.each(['שלום', 'חוף ירקון', 'רחוב צוק צפוני', 'רצל', 'יירקון'])('%s names nothing', (text) => {
	expect(isNamed(lookup, text)).toBe(false);
});

test.each([
	['ירקון', 'הירקון'],
	['רחוב ירקון', 'רחוב הירקון'],
	['גדוד העברי', 'הגדוד העברי'],
	['יהודה מכבי', 'יהודה המכבי'],
	['צוק צפוני', 'הצוק הצפוני'],
	['חוף צוק הצפוני', 'חוף הצוק הצפוני']
])('%s names the same streets and beaches as %s', (text, stored) => {
	expect(isNamed(without, text)).toBe(false);
	expect(isNamed(lookup, stored)).toBe(true);
	expect(answer(lookup, text)).toEqual(answer(lookup, stored));
});

test('hard mode judges a guess without its article like the stored name', () => {
	const begun = guess(lookup, newProgress(true), 'אלנבי').progress;
	const near = guess(lookup, begun, 'ירקון');
	expect(near).toEqual(guess(lookup, begun, 'הירקון'));
	expect(near.added).toHaveLength(1);
	const far = guess(lookup, begun, 'ברזל');
	expect(far).toEqual(guess(lookup, begun, 'הברזל'));
	expect(far.apart).toHaveLength(1);
});
