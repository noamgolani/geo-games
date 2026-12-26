import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { beachesIn } from './beaches';
import { guess, matcher, newProgress } from './engine';
import { hasLatin } from './english';
import { unpack } from './streets';

const city = unpack(JSON.parse(readFileSync('static/streets.json', 'utf8')));
const beaches = beachesIn(JSON.parse(readFileSync('static/places.json', 'utf8')));
const lookup = { ...matcher(city, beaches), articles: () => new Map<string, Set<string>>() };
const nothing = matcher({ ...city, streets: [] });
const without = { ...lookup, single: () => nothing };
const onlyWithout = {
	...lookup,
	single: () => {
		throw new Error('a second lookup was used');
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
const namesOf = (text: string) => [
	...new Set(answer(lookup, text).streets.map((code) => heOf.get(code)))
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
const silent = guesses.filter((text) => !isNamed(without, text));

const respelled = (word: string) => [
	word.replaceAll(/([וי])\1+/gu, '$1'),
	word.replace(/^ו(?!ו)/u, 'וו'),
	...Array.from(word.matchAll(/(?<=(.))([וי])(?=.)(?!\2)(?<!\2\2)/gu), ({ index }) =>
		[word.slice(0, index), word[index], word.slice(index)].join('')
	)
];
const spellingsOf = (he: string) => {
	const words = he.replaceAll(/["'()]/gu, '').split(/[\s-]+/u);
	return new Set(
		words.flatMap((word, at) =>
			respelled(word)
				.filter((spelling) => spelling !== word)
				.map((spelling) => words.with(at, spelling).join(' '))
		)
	);
};
const spellings = city.streets
	.filter(({ he }) => /[א-ת]/u.test(he))
	.flatMap(({ code, he }) => Array.from(spellingsOf(he), (text) => ({ code, he, text })));

test('every guess that names something names the same without a second lookup', () => {
	expect(guesses.length).toBeGreaterThan(13_600);
	expect(loud.length).toBeGreaterThan(12_000);
	expect(loud.map((text) => answer(onlyWithout, text))).toEqual(
		loud.map((text) => answer(without, text))
	);
});

test('of the guesses that named nothing, one now names a street', () => {
	const found = silent.filter((text) => isNamed(lookup, text));
	expect(found.map((text) => [text, namesOf(text)])).toEqual([['זיד', ['זייד אלכסנדר']]]);
});

test('a letter doubled or written once still names the street, and never a crowd', () => {
	expect(spellings.length).toBeGreaterThan(2700);
	const lost = spellings.filter(({ he, text }) => !namesOf(text).includes(he));
	expect(lost.filter(({ he }) => !he.includes('(')).map(({ text }) => text)).toEqual(['איילת']);
	expect(spellings.filter(({ text }) => namesOf(text).length > 3)).toEqual([]);
});

test('an English guess never reaches the second lookup', () => {
	const latin = ['Dizengo', ...silent].filter((text) => hasLatin(text));
	expect(latin.length).toBeGreaterThan(100);
	expect(latin.filter((text) => isNamed(onlyWithout, text))).toEqual([]);
});

test.each([
	['פריישמן', 'פרישמן'],
	['חוף היילטון', 'חוף הילטון'],
	['ירושליים', 'ירושלים'],
	['רחוב ירושליים', 'רחוב ירושלים']
])('%s names the same streets and beaches as %s', (text, stored) => {
	expect(isNamed(without, text)).toBe(false);
	expect(isNamed(lookup, stored)).toBe(true);
	expect(answer(lookup, text)).toEqual(answer(lookup, stored));
});

test('hard mode judges a respelled guess like the stored spelling', () => {
	const begun = guess(lookup, newProgress(true), 'אלנבי').progress;
	const far = guess(lookup, begun, 'פריישמן');
	expect(far).toEqual(guess(lookup, begun, 'פרישמן'));
	expect(far.apart).toHaveLength(1);
	expect(far.beaches.added).toHaveLength(1);
	const near = guess(lookup, begun, 'ביאליק');
	expect(near.added.length).toBeGreaterThan(0);
	expect(guess(lookup, begun, 'בייאליק')).toEqual(near);
});
