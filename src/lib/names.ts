export type Names = {
	full: Map<string, number[]>;
	partial: Map<string, { codes: number[]; names: Set<string> }>;
	elsewhere: Map<string, Set<string>>;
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

export const clean = (text: string): string[] =>
	text
		.normalize('NFKD')
		.replaceAll(/[\p{M}'"`׳״‘’“”]/gu, '')
		.split(/[\p{P}\p{Z}\s]+/u)
		.filter((word) => word !== '');

export const withoutTypes = (words: string[]): string[] => {
	const kept = words.filter((word) => !typeWords.has(word));
	return kept.length > 0 ? kept : words;
};

export const key = (words: string[]): string => [...new Set(words)].toSorted().join(' ');

const subsets = (words: string[]): string[][] =>
	words.reduce<string[][]>((all, word) => all.flatMap((some) => [some, [...some, word]]), [[]]);

export const hebrew = (text: string) => {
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

export const partNamedBy = (lookup: Names, guessKey: string, guarded: boolean): number[] => {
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

export const noNames = (): Names => ({ full: new Map(), partial: new Map(), elsewhere: new Map() });

export const leadOfName = (words: string[], optional: string[]): string =>
	leadOf(words.filter((word) => !optional.includes(word)));
