import type { StreetFile } from './streets';

export type Progress = { named: number[] };

export type GuessResult = { progress: Progress; matched: number[] };

const longestSaved = 100_000;

export const newProgress = (): Progress => ({ named: [] });

export const guess = (file: StreetFile, progress: Progress, text: string): GuessResult => {
	const name = text.trim();
	const matched = file.streets.filter((street) => street.he === name).map((street) => street.code);
	const named = [...new Set([...progress.named, ...matched])];
	return { progress: { named }, matched };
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
