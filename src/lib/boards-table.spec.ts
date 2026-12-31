import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import { he } from './boards-strings.ts';
import Table from './boards-table.svelte';

const day = new Date().toISOString().slice(0, 10);

const rowsOf = (members: { nickname: string; own: boolean; score: number[] }[]) => {
	const { body } = render(Table, {
		props: { words: he, top: 0, members: members.map((member) => ({ ...member, day })) }
	});
	return body.split('role="row"').slice(2);
};

const words = (html = '') =>
	html
		.replaceAll(/<!--.*?-->/gu, '')
		.replaceAll(/^[^>]*>|<[^>]*(?:>|$)/gu, ' ')
		.replaceAll(/\s+/gu, ' ')
		.trim();

test('a row holds the place, the nickname, the day and both modes, and the own row says so in words', () => {
	const rows = rowsOf([
		{ nickname: 'Dana', own: false, score: [851, 319_700, 97, 48_200] },
		{ nickname: 'שירה', own: true, score: [2445, 732_229, 0, 0] }
	]);
	expect(rows.map((row) => words(row))).toEqual([
		'1 Dana היום 319.7 851 · 43.6% 48.2 97 · 6.5%',
		'2 שירה אתם היום 732.2 2,445 · 100% –'
	]);
	expect(rows[1]).toContain('aria-label="אין תוצאה"');
	expect(rows[0]).not.toContain('aria-label');
});

test('markup in a stored nickname is shown as text, in its own bdi', () => {
	const [row] = rowsOf([{ nickname: '<img src=x>', own: false, score: [0, 0, 0, 0] }]);
	expect(row).toMatch(/<bdi[^>]*>&lt;img src=x><\/bdi>/u);
	expect(row).not.toContain('<img');
});
