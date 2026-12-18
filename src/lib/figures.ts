import type { Score } from './engine.ts';

export type Figures = { km: string; percent: string; named: string; total: string };

const number = new Intl.NumberFormat('he', {
	maximumFractionDigits: 1,
	maximumSignificantDigits: 1,
	roundingPriority: 'morePrecision',
	roundingMode: 'trunc'
});

export const figures = (score: Score): Figures => ({
	km: number.format(score.km),
	percent: number.format(score.percent),
	named: number.format(score.named),
	total: number.format(score.total)
});
