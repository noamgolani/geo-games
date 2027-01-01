import { type Articles, articlesIn, withArticles } from './articles';
import { type Beach, beachGuess, beachNames, type BeachNames } from './beaches';
import { consonantNames, guessKeys, hasLatin, secondCheck, spellingGap } from './english';
import {
	addName,
	clean,
	hebrew,
	key,
	leadOfName,
	namedBy,
	type Names,
	noNames,
	partNamedBy,
	withoutTypes
} from './names';

export { type Beach, unpackBeaches } from './beaches';
export type { Focus, NamedStreet, NameFile, StreetFile } from './streets';
export { unpack } from './streets';
export { hasLatin } from './english';
export { addName, namedBy } from './names';
import type { NamedStreet, NameFile, StreetFile } from './streets';
import { reachable, type Touch, touchOf } from './touch';

type Codes = { named: number[]; beaches: number[] };

export type Progress = Codes & { hard: boolean; unknown?: Codes };

export type Matcher = {
	hebrew: Names;
	english: () => Names;
	touch: () => Touch;
	streets: NamedStreet[];
	beaches: BeachNames;
	single: () => Matcher;
	articles: () => Articles;
};

export type GuessResult = {
	progress: Progress;
	matched: number[];
	added: number[];
	apart: number[];
	beaches: { matched: number[]; added: number[] };
};

const longestSaved = 100_000;

const readsDoubledLetters = true;

const readsDroppedArticle = true;

const singled = (text: string): string => text.replaceAll(/([וי])\1+/gu, '$1');

export const newProgress = (hard = false): Progress => ({
	named: [],
	beaches: [],
	hard
});

const englishNamesOf = (file: NameFile): Names => {
	const lookup = noNames();
	for (const street of file.streets) {
		const { words, optional } = hebrew(street.he);
		const names = consonantNames(street, leadOfName(words, optional), optional);
		for (const name of names.hebrew)
			addName(lookup, street.code, true, name.words, name.optional, street.he);
		for (const name of names.other) addName(lookup, street.code, false, name, [], street.he);
	}
	return lookup;
};

export const namer = (file: NameFile, beaches: Beach[] = []): Matcher => {
	const lookup = noNames();
	let built: Names | undefined;
	let single: Matcher | undefined;
	let articles: Articles | undefined;
	for (const street of file.streets) {
		const { words, optional } = hebrew(street.he);
		addName(lookup, street.code, true, words, [...optional, String(street.code)]);
		for (const alternative of street.heAlt ?? []) {
			const other = hebrew(alternative);
			addName(lookup, street.code, false, other.words, other.optional);
		}
	}
	return {
		hebrew: lookup,
		english: () => (built ??= englishNamesOf(file)),
		touch: () => {
			throw new Error('No lines yet');
		},
		streets: file.streets,
		beaches: beachNames(beaches),
		single: () =>
			(single ??= namer(
				{
					...file,
					streets: file.streets.map((street) => ({
						...street,
						he: singled(street.he),
						heAlt: street.heAlt?.map((name) => singled(name))
					}))
				},
				beaches.map((beach) => ({
					...beach,
					he: singled(beach.he),
					other: beach.other.map(singled)
				}))
			)),
		articles: () =>
			(articles ??= articlesIn(
				[
					...file.streets.flatMap(({ he, heAlt = [] }) => [he, ...heAlt]),
					...beaches.map(({ he }) => he)
				],
				lookup
			))
	};
};

export const withTouch = (lookup: Matcher, file: StreetFile): Matcher => {
	let touch: Touch | undefined;
	return { ...lookup, touch: () => (touch ??= touchOf(file)) };
};

export const matcher = (file: StreetFile, beaches?: Beach[]): Matcher =>
	withTouch(namer(file, beaches), file);

const namedByLead = (lookup: Matcher, street: NamedStreet): boolean => {
	const { words, optional } = hebrew(street.he);
	return partNamedBy(lookup.hebrew, leadOfName(words, optional), true).includes(street.code);
};

const english = (lookup: Matcher, text: string): number[] => {
	const guessKey = key(guessKeys(text));
	const streets = (codes: number[]) =>
		lookup.streets.filter((street) => codes.includes(street.code));
	const part = streets(partNamedBy(lookup.english(), guessKey, false));
	return secondCheck(
		text,
		streets(lookup.english().full.get(guessKey) ?? []),
		guessKey.includes(' ') ? part : part.filter((street) => namedByLead(lookup, street))
	).map((street) => street.code);
};

type Heard = { matched: number[]; shore: number[] };

const heard = (lookup: Matcher, text: string): Heard => {
	const { only, codes: shore } = beachGuess(lookup.beaches, text);
	if (only) return { matched: [], shore };
	if (!hasLatin(text))
		return { matched: [...namedBy(lookup.hebrew, withoutTypes(clean(text)))], shore };
	const matched = english(lookup, text);
	if (matched.length === 0 || shore.length === 0) return { matched, shore };
	const beachGap = spellingGap(
		text,
		lookup.beaches.all.filter((beach) => shore.includes(beach.code))
	);
	const streetGap = spellingGap(
		text,
		lookup.streets.filter((street) => matched.includes(street.code))
	);
	return {
		matched: beachGap < streetGap ? [] : matched,
		shore: streetGap < beachGap ? [] : shore
	};
};

const namesNothing = ({ matched, shore }: Heard): boolean =>
	matched.length === 0 && shore.length === 0;

const heardAnyway = (lookup: Matcher, text: string): Heard => {
	const said = heard(lookup, text);
	if (!namesNothing(said) || hasLatin(text)) return said;
	const undoubled = readsDoubledLetters
		? heard(lookup.single(), singled(clean(text).join(' ')))
		: said;
	if (!namesNothing(undoubled) || !readsDroppedArticle) return undoubled;
	const whole = withArticles(lookup.articles(), text);
	return whole === undefined ? undoubled : heard(lookup, whole);
};

export const guess = (lookup: Matcher, progress: Progress, text: string): GuessResult => {
	const { matched, shore } = heardAnyway(lookup, text);
	const wanted = matched.filter((code) => !progress.named.includes(code));
	const added = progress.hard ? reachable(lookup.touch(), progress.named, wanted) : wanted;
	const apart = wanted.filter((code) => !added.includes(code));
	const found = shore.filter((code) => !progress.beaches.includes(code));
	return {
		progress: {
			...progress,
			named: added.length > 0 ? [...progress.named, ...added] : progress.named,
			beaches: found.length > 0 ? [...progress.beaches, ...found] : progress.beaches
		},
		matched: matched.filter((code) => !apart.includes(code)),
		added,
		apart,
		beaches: { matched: shore, added: found }
	};
};

export const answer = ({ matched, added, apart, beaches }: GuessResult) => {
	const isNew = added.length > 0 || beaches.added.length > 0;
	if (apart.length > 0 && !isNew && matched.length === 0) return 'apart';
	if (matched.length === 0 && beaches.matched.length === 0) return 'missed';
	if (added.length > 0) return 'found';
	return isNew ? 'beach' : 'again';
};

export type Score = { km: number; percent: number; named: number; total: number };

export const score = (file: NameFile, progress: Progress): Score => {
	const named = new Set(progress.named);
	const scored = file.streets.filter((street) => named.has(street.code));
	const km = scored.reduce((sum, street) => sum + street.km, 0);
	const total = file.streetCount;
	const percent = scored.length === total ? 100 : (km / file.totalKm) * 100;
	return { km, percent, named: scored.length, total };
};

export const progressKey = (hard: boolean): string =>
	hard ? 'geo-games:hard-progress' : 'geo-games:progress';

const both = (one: Codes, two: Codes): Codes => ({
	named: [...new Set([...one.named, ...two.named])],
	beaches: [...new Set([...one.beaches, ...two.beaches])]
});

export const union = (one: Progress, two: Progress): Progress => ({
	...one,
	...both(one, two),
	unknown:
		one.unknown && two.unknown ? both(one.unknown, two.unknown) : (one.unknown ?? two.unknown)
});

export const saveProgress = ({ named, beaches, unknown }: Progress): string => {
	const known = JSON.stringify({ named, beaches });
	if (!unknown) return known;
	const all = JSON.stringify(both({ named, beaches }, unknown));
	return all.length > longestSaved ? known : all;
};

const sorted = (saved: unknown[], places: { code: number }[]) => {
	const codes = new Set(places.map((place) => place.code));
	const whole = new Set(saved.filter((code): code is number => Number.isSafeInteger(code)));
	return {
		known: [...whole].filter((code) => codes.has(code)),
		unknown: [...whole].filter((code) => !codes.has(code))
	};
};

export const loadProgress = (
	file: Pick<NameFile, 'streets'>,
	saved: string | null,
	hard = false,
	beaches: Beach[] = []
): Progress => {
	let parsed: { named?: unknown; beaches?: unknown } | null = null;
	try {
		if (saved && saved.length <= longestSaved) parsed = JSON.parse(saved);
	} catch {}
	if (!Array.isArray(parsed?.named)) return newProgress(hard);
	const streets = sorted(parsed.named, file.streets);
	const shore = sorted(Array.isArray(parsed.beaches) ? parsed.beaches : [], beaches);
	const unknown = { named: streets.unknown, beaches: shore.unknown };
	const strange = unknown.named.length + unknown.beaches.length > 0;
	return {
		named: streets.known,
		beaches: shore.known,
		hard,
		...(strange && { unknown })
	};
};
