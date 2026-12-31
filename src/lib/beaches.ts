import {
	consonantNames,
	guessKeys,
	hasLatin,
	hasTypeWord,
	secondCheck,
	type Spelled
} from './english';
import { addName, clean, key, type Names, noNames } from './names';

export type Beach = { code: number; he: string; en: string; other: string[]; shore: boolean };

type Places = { features: { properties: Partial<Beach> & { kind: string } }[] };

export const beachesIn = (places: Places): Beach[] =>
	places.features.flatMap(({ properties: { kind, code, he, en, other = [] } }) => {
		if (code === undefined || !he || !en) return [];
		return [{ code, he, en, other, shore: kind === 'shore' }];
	});

export const packBeaches = (beaches: Beach[]): string =>
	beaches
		.map(({ he, en, shore, other }) =>
			[he, en, shore ? 1 : '', ...other].join('|').replace(/\|$/u, '')
		)
		.join('\n');

export const unpackBeaches = (packed: string): Beach[] =>
	packed.split('\n').map((line, index) => {
		const [he = '', en = '', shore, ...other] = line.split('|');
		return { code: index + 1, he, en, other, shore: shore === '1' };
	});

export type BeachNames = { hebrew: Names; english: Names; all: Spelled[] };

type BeachGuess = { only: boolean; codes: number[] };

const beachWord = /(?<!\p{L})(?:חוף|beach)(?!\p{L})/giu;

const beachSides = new Set(['הצפוני', 'הדרומי']);

const bareNamesBeach = true;

export const beachNames = (beaches: Beach[]): BeachNames => {
	const all = beaches.map((beach) => ({ ...beach, en: [beach.en] }));
	const names = { hebrew: noNames(), english: noNames(), all };
	for (const beach of all) {
		const sides = clean(beach.he).filter((word) => beachSides.has(word));
		for (const name of [beach.he, ...beach.other])
			addName(names.hebrew, beach.code, false, clean(name), sides);
		const { hebrew: spoken, other } = consonantNames(beach, '', sides);
		for (const name of spoken) addName(names.english, beach.code, false, name.words, name.optional);
		for (const name of other) addName(names.english, beach.code, false, name, []);
	}
	return names;
};

export const beachGuess = (beaches: BeachNames, text: string): BeachGuess => {
	const spoken = text.normalize('NFKD').replaceAll(/\p{M}/gu, '');
	const bare = spoken.replaceAll(beachWord, ' ');
	const said = bare !== spoken;
	if (hasTypeWord(bare) || (!said && !bareNamesBeach)) return { only: false, codes: [] };
	const latin = hasLatin(bare);
	const whole =
		(latin
			? beaches.english.full.get(key(guessKeys(bare)))
			: beaches.hebrew.full.get(key(clean(bare)))) ?? [];
	const codes = latin
		? secondCheck(
				bare,
				beaches.all.filter((beach) => whole.includes(beach.code)),
				[]
			).map((beach) => beach.code)
		: whole;
	return { only: said && codes.length > 0, codes };
};
