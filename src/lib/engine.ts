import type { Street, StreetFile } from './streets';

export type Progress = { named: number[] };

export type Matcher = ReadonlyMap<string, number[]>;

export type GuessResult = { progress: Progress; matched: number[]; added: number[] };

const typeWords = new Set(['רחוב', 'רח', 'שדרות', 'שד', 'דרך', 'סמטת', 'סמ', 'כיכר']);

const words = (text: string): string[] =>
	text
		.normalize('NFKD')
		.replaceAll(/[\p{M}'"`׳״‘’“”]/gu, '')
		.split(/[\p{P}\p{Z}\s]+/u)
		.filter((word) => word !== '' && !typeWords.has(word));

const key = (text: string): string => words(text).join('');

const keys = (street: Street): string[] => [key(street.he)];

export const newProgress = (): Progress => ({ named: [] });

export const matcher = (file: StreetFile): Matcher => {
	const lookup = new Map<string, number[]>();
	for (const street of file.streets)
		for (const streetKey of keys(street)) {
			if (streetKey === '') continue;
			const codes = lookup.get(streetKey) ?? [];
			if (!codes.includes(street.code)) codes.push(street.code);
			lookup.set(streetKey, codes);
		}
	return lookup;
};

export const guess = (lookup: Matcher, progress: Progress, text: string): GuessResult => {
	const matched = [...(lookup.get(key(text)) ?? [])];
	const added = matched.filter((code) => !progress.named.includes(code));
	return { progress: { named: [...progress.named, ...added] }, matched, added };
};
