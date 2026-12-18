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

const longestSaved = 100_000;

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
	let parsed: { named?: unknown } | null;
	try {
		parsed = JSON.parse(saved);
	} catch {
		return newProgress();
	}
	const named = parsed?.named;
	if (!Array.isArray(named)) return newProgress();
	const codes = new Set(file.streets.map((street) => street.code));
	return { named: [...new Set(named.filter((code) => codes.has(code)))] };
};
