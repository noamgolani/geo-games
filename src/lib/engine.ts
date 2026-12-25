import { consonantNames, guessKeys, hasLatin, secondCheck } from './english';

export { hasLatin } from './english';
import type { Street, StreetFile } from './streets';
import { reachable, type Touch, touchOf } from './touch';

export type Progress = { named: number[]; ended: boolean; hard: boolean };

export type Names = {
	full: Map<string, number[]>;
	partial: Map<string, { codes: number[]; names: Set<string> }>;
	elsewhere: Map<string, Set<string>>;
};

export type Matcher = {
	hebrew: Names;
	english: () => Names;
	touch: () => Touch;
	streets: Street[];
};

export type GuessResult = {
	progress: Progress;
	matched: number[];
	added: number[];
	apart: number[];
};

const typeWords = new Set('רחוב רח שדרות שדרת שד דרך סמטת סימטת סמ כיכר ככר'.split(' '));

const titles = new Set([
	'הרב',
	'דר',
	'ד',
	'פרופ',
	'פרופסור',
	'סר',
	'אלוף',
	'האלוף',
	'השופט',
	'אדר',
	'ר',
	'המנצח',
	'הארכאולוג',
	'נתיבי'
]);

const generic = new Set([
	'בן',
	'בת',
	'בר',
	'אבן',
	'בני',
	'בית',
	'קהילת',
	'עין',
	'רב',
	'רבי',
	'הרבי',
	'רבנו',
	'חכמי',
	'גבעת',
	'נחל',
	'מסילת',
	'נוה',
	'באר',
	'כפר',
	'הר',
	'תל',
	'יד',
	'האחים',
	'שבט',
	'נחלת',
	'מרכז',
	'נמל',
	'שער',
	'שערי',
	'גוש',
	'קרית',
	'כרם',
	'זכרון',
	'עמק',
	'משמר',
	'עולי',
	'גולי',
	'חיל',
	'קרן',
	'חסידי',
	'מדרש',
	'בעל',
	'מעפילי',
	'נס',
	'דה',
	'עבד',
	'גן',
	'מעלה',
	'המלך',
	'פרי',
	'מאור'
]);

const crowd = 3;

const shortest = 3;

const givenName = 2;

const clean = (text: string): string[] =>
	text
		.normalize('NFKD')
		.replaceAll(/[\p{M}'"`׳״‘’“”]/gu, '')
		.split(/[\p{P}\p{Z}\s]+/u)
		.filter((word) => word !== '');

const withoutTypes = (words: string[]): string[] => {
	const kept = words.filter((word) => !typeWords.has(word));
	return kept.length > 0 ? kept : words;
};

const key = (words: string[]): string => [...new Set(words)].toSorted().join(' ');

const subsets = (words: string[]): string[][] =>
	words.reduce<string[][]>((all, word) => all.flatMap((some) => [some, [...some, word]]), [[]]);

const hebrew = (text: string) => {
	const tagged = text
		.split(/[()]/u)
		.flatMap((part, index) =>
			clean(part).map((word) => ({ word, optional: index % 2 === 1 || titles.has(word) }))
		);
	const kept = withoutTypes(tagged.map(({ word }) => word));
	const words = tagged.filter(({ word }) => kept.includes(word));
	return {
		words: words.map(({ word }) => word),
		optional: words.filter(({ optional }) => optional).map(({ word }) => word)
	};
};

const withCode = (codes: number[], code: number): number[] =>
	codes.includes(code) ? codes : [...codes, code];

const leadOf = (must: string[]): string => {
	const [first = '', second = first] = must;
	return generic.has(first) ? second : first;
};

export const addName = (
	lookup: Names,
	code: number,
	byPart: boolean,
	words: string[],
	optional: string[],
	name = key(words)
) => {
	const required = words.filter((word) => !optional.includes(word));
	const must = required.length > 0 ? required : words;
	const may = required.length > 0 ? optional : [];
	const lead = leadOf(must);
	for (const fullKey of [...subsets(may).map((some) => key([...must, ...some])), words.join('')])
		lookup.full.set(fullKey, withCode(lookup.full.get(fullKey) ?? [], code));
	if (!byPart) return;
	const rest = must.filter((word) => word !== lead);
	for (const some of subsets(rest).filter((subset) => subset.length < rest.length))
		for (const more of subsets(may)) {
			const partialKey = key([lead, ...some, ...more]);
			const partial = lookup.partial.get(partialKey) ?? { codes: [], names: new Set() };
			lookup.partial.set(partialKey, {
				codes: withCode(partial.codes, code),
				names: partial.names.add(name)
			});
		}
	for (const word of words)
		if (word !== lead)
			lookup.elsewhere.set(word, (lookup.elsewhere.get(word) ?? new Set()).add(name));
};

const partNamedBy = (lookup: Names, guessKey: string, guarded: boolean): number[] => {
	const partial = lookup.partial.get(guessKey);
	const known = partial !== undefined && guessKey.replaceAll(' ', '').length >= shortest;
	const allowed =
		known &&
		(!guarded ||
			(partial.names.size <= crowd &&
				(guessKey.includes(' ') || (lookup.elsewhere.get(guessKey)?.size ?? 0) < givenName)));
	return allowed ? partial.codes : [];
};

export const namedBy = (lookup: Names, words: string[]): number[] =>
	lookup.full.get(key(words)) ?? partNamedBy(lookup, key(words), true);

const longestSaved = 100_000;

export const newProgress = (hard = false): Progress => ({ named: [], ended: false, hard });

const noNames = (): Names => ({ full: new Map(), partial: new Map(), elsewhere: new Map() });

const leadOfName = (words: string[], optional: string[]): string =>
	leadOf(words.filter((word) => !optional.includes(word)));

const englishNamesOf = (file: StreetFile): Names => {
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

export const matcher = (file: StreetFile): Matcher => {
	const lookup = noNames();
	let built: Names | undefined;
	let touch: Touch | undefined;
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
		touch: () => (touch ??= touchOf(file)),
		streets: file.streets
	};
};

const namedByLead = (lookup: Matcher, street: Street): boolean => {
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

export const guess = (lookup: Matcher, progress: Progress, text: string): GuessResult => {
	const matched = hasLatin(text)
		? english(lookup, text)
		: [...namedBy(lookup.hebrew, withoutTypes(clean(text)))];
	if (progress.ended) return { progress, matched, added: [], apart: [] };
	const wanted = matched.filter((code) => !progress.named.includes(code));
	const added = progress.hard ? reachable(lookup.touch(), progress.named, wanted) : wanted;
	const apart = wanted.filter((code) => !added.includes(code));
	return {
		progress: { ...progress, named: [...progress.named, ...added] },
		matched: matched.filter((code) => !apart.includes(code)),
		added,
		apart
	};
};

export const reveal = (progress: Progress): Progress => ({ ...progress, ended: true });

export type Score = { km: number; percent: number; named: number; total: number };

export const score = (file: StreetFile, progress: Progress): Score => {
	const named = new Set(progress.named);
	const scored = file.streets.filter((street) => named.has(street.code));
	const km = scored.reduce((sum, street) => sum + street.km, 0);
	const total = file.streetCount;
	const percent = scored.length === total ? 100 : (km / file.totalKm) * 100;
	return { km, percent, named: scored.length, total };
};

export const progressKey = (hard: boolean): string =>
	hard ? 'geo-games:hard-progress' : 'geo-games:progress';

export const saveProgress = ({ named, ended }: Progress): string =>
	JSON.stringify({ named, ended });

export const loadProgress = (file: StreetFile, saved: string | null, hard = false): Progress => {
	if (saved === null || saved.length > longestSaved) return newProgress(hard);
	let parsed: { named?: unknown; ended?: unknown } | null;
	try {
		parsed = JSON.parse(saved);
	} catch {
		return newProgress(hard);
	}
	const named = parsed?.named;
	if (!Array.isArray(named)) return newProgress(hard);
	const codes = new Set(file.streets.map((street) => street.code));
	return {
		named: [...new Set(named.filter((code) => codes.has(code)))],
		ended: parsed?.ended === true,
		hard
	};
};
