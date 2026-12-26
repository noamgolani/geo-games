import { appendFile } from 'node:fs/promises';
import { mean } from './verdict.ts';

const taken = new Map<string, number[]>();

export const take = (figure: string, value: number | undefined) => {
	if (value === undefined || !Number.isFinite(value)) return;
	taken.set(figure, [...(taken.get(figure) ?? []), value]);
};

const rounded = (value: number) => Math.round(value * 10) / 10;

const spread = (values: number[]) => {
	const middle = mean(values);
	const squares = values.reduce((sum, value) => sum + (value - middle) ** 2, 0);
	return values.length < 2 ? 0 : Math.sqrt(squares / (values.length - 1));
};

export const report = async () => {
	const rows = [...taken].map(([figure, values]) => ({
		figure,
		runs: values.length,
		mean: rounded(mean(values)),
		spread: rounded(spread(values)),
		lowest: rounded(Math.min(...values)),
		highest: rounded(Math.max(...values)),
		values: values.map((value) => rounded(value))
	}));
	taken.clear();
	for (const row of rows) console.log(JSON.stringify(row));
	const lines = rows.map(
		(row) =>
			`| ${row.figure} | ${row.runs} | ${row.mean} | ${row.spread} | ${row.lowest} | ${row.highest} |`
	);
	await appendFile(
		process.env.GITHUB_STEP_SUMMARY ?? '/dev/null',
		`\n| Figure | Runs | Mean | Spread | Lowest | Highest |\n|---|---|---|---|---|---|\n${lines.join('\n')}\n`
	);
};

export const tried = async (what: string, work: () => Promise<void>) => {
	try {
		await work();
	} catch (error) {
		console.log(JSON.stringify({ failed: what, error: String(error) }));
	}
};
