import { existsSync, globSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { en, he } from '../src/lib/strings.ts';

test('the built page holds the how to play note in both languages before any script runs', () => {
	const page = readFileSync('build/index.html', 'utf8');
	const note = /<aside class="note.*?<\/aside>/su.exec(page)?.[0];
	expect(note).toContain(he.how_to_play);
	expect(note).toContain(en.how_to_play);
});

test('search engines get a description, one address and a valid robots.txt', () => {
	const page = readFileSync('build/index.html', 'utf8');
	expect(page).toMatch(/<meta\s+name="description"\s+content="[^"]{50,160}"/u);
	expect(page.match(/<link rel="canonical"[^>]*>/gu)).toEqual([
		'<link rel="canonical" href="https://rehov.app/" />'
	]);
	expect(readFileSync('build/robots.txt', 'utf8')).toBe('User-agent: *\nAllow: /\n');
});

test('the start script fills the page data before SvelteKit, which reads it once, can run', () => {
	const start = globSync('build/_app/immutable/entry/start.*.js');
	const first = new Set(start);
	for (const file of first)
		for (const [, path = ''] of readFileSync(file, 'utf8').matchAll(/(?:from|import)"(\.[^"]+)"/gu))
			first.add(join(file, '..', path));
	expect(first.size).toBeGreaterThan(2);
	const readers = [...first].filter((file) => readFileSync(file, 'utf8').includes('/payload.'));
	expect(readers).toEqual(start);
});

test('an unknown address gets the not found page, because 404.html is at the top of the site', () => {
	expect(existsSync('build/404.html')).toBe(true);
});

test('every stylesheet is written into the page, so none can fail to load', () => {
	const page = readFileSync('build/index.html', 'utf8');
	const sheets = globSync('build/**/*.css').map((file) => file.replace(/^build\//u, ''));
	expect(sheets.length).toBeGreaterThan(0);
	expect(sheets.filter((file) => !page.includes(`${file}" rel="stylesheet" disabled`))).toEqual([]);
});
