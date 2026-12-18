import type { StreetFile } from './streets';

export type Progress = { named: number[]; ended: boolean };

export type Matcher = {
	full: Map<string, number[]>;
	partial: Map<string, { codes: number[]; names: Set<string> }>;
	elsewhere: Map<string, Set<string>>;
};

export type GuessResult = { progress: Progress; matched: number[]; added: number[] };

const typeWords = new Set(['רחוב', 'רח', 'שדרות', 'שד', 'דרך', 'סמטת', 'סמ', 'כיכר']);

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

export const addName = (
	lookup: Matcher,
	code: number,
	scored: boolean,
	words: string[],
	optional: string[]
) => {
	const required = words.filter((word) => !optional.includes(word));
	const must = required.length > 0 ? required : words;
	const may = required.length > 0 ? optional : [];
	const [first = '', second = first] = must;
	const lead = generic.has(first) ? second : first;
	const name = key(words);
	for (const fullKey of [...subsets(may).map((some) => key([...must, ...some])), words.join('')])
		lookup.full.set(fullKey, withCode(lookup.full.get(fullKey) ?? [], code));
	if (!scored) return;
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

export const namedBy = (lookup: Matcher, words: string[]): number[] => {
	const guessKey = key(words);
	const partial = lookup.partial.get(guessKey);
	const allowed =
		partial !== undefined &&
		partial.names.size <= crowd &&
		guessKey.replaceAll(' ', '').length >= shortest &&
		(guessKey.includes(' ') || (lookup.elsewhere.get(guessKey)?.size ?? 0) < givenName);
	return lookup.full.get(guessKey) ?? (allowed ? partial.codes : []);
};

const longestSaved = 100_000;

export const newProgress = (): Progress => ({ named: [], ended: false });

export const matcher = (file: StreetFile): Matcher => {
	const lookup: Matcher = { full: new Map(), partial: new Map(), elsewhere: new Map() };
	for (const street of file.streets) {
		const { words, optional } = hebrew(street.he);
		addName(lookup, street.code, !street.unscored, words, optional);
	}
	return lookup;
};

export const guess = (lookup: Matcher, progress: Progress, text: string): GuessResult => {
	const matched = [...namedBy(lookup, withoutTypes(clean(text)))];
	if (progress.ended) return { progress, matched, added: [] };
	const added = matched.filter((code) => !progress.named.includes(code));
	return { progress: { named: [...progress.named, ...added], ended: false }, matched, added };
};

export const reveal = (progress: Progress): Progress => ({ named: progress.named, ended: true });

export type Score = { km: number; percent: number; named: number; total: number };

export const score = (file: StreetFile, progress: Progress): Score => {
	const named = new Set(progress.named);
	const scored = file.streets.filter((street) => !street.unscored && named.has(street.code));
	const km = scored.reduce((sum, street) => sum + street.km, 0);
	const total = file.streetCount;
	const percent = scored.length === total ? 100 : (km / file.totalKm) * 100;
	return { km, percent, named: scored.length, total };
};

export const saveProgress = (progress: Progress): string => JSON.stringify(progress);

export const loadProgress = (file: StreetFile, saved: string | null): Progress => {
	if (saved === null || saved.length > longestSaved) return newProgress();
	let parsed: { named?: unknown; ended?: unknown } | null;
	try {
		parsed = JSON.parse(saved);
	} catch {
		return newProgress();
	}
	const named = parsed?.named;
	if (!Array.isArray(named)) return newProgress();
	const codes = new Set(file.streets.map((street) => street.code));
	return {
		named: [...new Set(named.filter((code) => codes.has(code)))],
		ended: parsed?.ended === true
	};
};
