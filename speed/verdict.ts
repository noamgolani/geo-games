import { appendFile } from 'node:fs/promises';
import { expect } from '@playwright/test';

type Row = { figure: string; value: number; limit: string; within: boolean; enforced: boolean };

export const atMost = (figure: string, value: number, limit: number, enforced: boolean): Row => ({
	figure,
	value,
	limit: `≤ ${limit}`,
	within: value <= limit,
	enforced
});

export const atLeast = (figure: string, value: number, limit: number, enforced: boolean): Row => ({
	figure,
	value,
	limit: `≥ ${limit}`,
	within: value >= limit,
	enforced
});

export const shown = (figure: string, value: number): Row => ({
	figure,
	value,
	limit: '',
	within: true,
	enforced: false
});

export const verdict = async (title: string, rows: Row[]) => {
	console.log(
		JSON.stringify({ [title]: Object.fromEntries(rows.map((row) => [row.figure, row.value])) })
	);
	const lines = rows.map(
		(row) =>
			`| ${row.figure} | ${row.value < 1 ? row.value.toFixed(3) : Math.round(row.value)} | ${row.limit} | ${row.limit && (row.enforced ? 'fails the build' : 'reported only')} | ${row.limit && (row.within ? 'within' : '**over**')} |`
	);
	await appendFile(
		process.env.GITHUB_STEP_SUMMARY ?? '/dev/null',
		`\n### ${title}\n\n| Figure | Value | Limit | Kind | Result |\n|---|---|---|---|---|\n${lines.join('\n')}\n`
	);
	for (const row of rows.filter(({ enforced }) => enforced))
		expect.soft(row.within, `${row.figure}: ${row.value}, limit ${row.limit}`).toBe(true);
};

export const mean = (values: number[]) =>
	values.reduce((sum, value) => sum + value, 0) / values.length;

export const median = (values: number[]) =>
	values.toSorted((a, b) => a - b)[Math.floor(values.length / 2)] ?? Infinity;
