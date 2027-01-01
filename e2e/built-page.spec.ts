import { existsSync, globSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { beachesIn, unpackBeaches } from '../src/lib/beaches.ts';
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

test('a chat that shows a link preview gets every tag, and only the preview names the picture', () => {
	const page = readFileSync('build/index.html', 'utf8');
	const tags = [
		...page.matchAll(/<meta\s+(?:property|name)="((?:og|twitter):[^"]+)"\s+content="([^"]*)"/gu)
	].map(([, name, content]) => [name, content]);
	const [, description] = /<meta\s+name="description"\s+content="([^"]*)"/u.exec(page) ?? [];
	expect(tags).toEqual([
		['og:title', he.title],
		['og:description', description],
		['og:url', 'https://rehov.app/'],
		['og:type', 'website'],
		['og:locale', 'he_IL'],
		['og:locale:alternate', 'en_US'],
		['og:image', 'https://rehov.app/preview.png'],
		['og:image:type', 'image/png'],
		['og:image:width', '1200'],
		['og:image:height', '630'],
		['og:image:alt', he.map_label],
		['twitter:card', 'summary_large_image']
	]);
	expect(page.split('preview.png')).toHaveLength(2);
	expect(existsSync('build/preview.png')).toBe(true);
	const scripts = globSync('build/**/*.js').map((file) => readFileSync(file, 'utf8'));
	expect(scripts.filter((script) => script.includes('preview.png'))).toEqual([]);
});

test('the page carries every beach and shore place, so the game asks for no page data', () => {
	const page = readFileSync('build/index.html', 'utf8');
	const [, packed = ''] = /<body[^>]* data-beaches="([^"]*)"/u.exec(page) ?? [];
	const text = packed.replaceAll('&quot;', '"').replaceAll('&amp;', '&');
	const places = JSON.parse(readFileSync('static/places.json', 'utf8'));
	expect(unpackBeaches(text)).toEqual(beachesIn(places));
	expect(existsSync('build/__data.json')).toBe(false);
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

const boardFiles = (site: string) =>
	globSync(`${site}/**/*.{js,html}`).filter((file) =>
		readFileSync(file, 'utf8').includes('/api/boards')
	);

test('boards are switched off: the built site holds no board code and never names their address', () => {
	expect(boardFiles('build-boards')).toHaveLength(1);
	expect(boardFiles('build')).toEqual([]);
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
