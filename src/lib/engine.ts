import type { StreetFile } from './streets';

export type Progress = { named: number[] };

export type GuessResult = { progress: Progress; matched: number[] };

export const newProgress = (): Progress => ({ named: [] });

export const guess = (file: StreetFile, progress: Progress, text: string): GuessResult => {
	const name = text.trim();
	debugger;
	const matched = file.streets.filter((street) => street.he === name).map((street) => street.code);
	const named = [...new Set([...progress.named, ...matched])];
	return { progress: { named }, matched };
};
