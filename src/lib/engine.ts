import type { StreetFile } from './streets';

export type Progress = { named: number[]; ended: boolean };

export type GuessResult = { progress: Progress; matched: number[] };

const longestSaved = 100_000;

export const newProgress = (): Progress => ({ named: [], ended: false });

export const guess = (file: StreetFile, progress: Progress, text: string): GuessResult => {
	const name = text.trim();
	const matched = file.streets.filter((street) => street.he === name).map((street) => street.code);
	if (progress.ended) return { progress, matched };
	const named = [...new Set([...progress.named, ...matched])];
	return { progress: { named, ended: false }, matched };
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
