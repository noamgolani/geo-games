import type { StreetFile } from './streets';

export type Progress = { named: number[] };

export type GuessResult = { progress: Progress; matched: number[] };

export const newProgress = (): Progress => ({ named: [] });

export const guess = (file: StreetFile, progress: Progress, text: string): GuessResult => {
	const name = text.trim();
	const matched = file.streets.filter((street) => street.he === name).map((street) => street.code);
	const named = [...new Set([...progress.named, ...matched])];
	return { progress: { named }, matched };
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
