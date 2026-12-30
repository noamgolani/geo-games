import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { answerFault, brokenAtEnd, filesOf, gather, linksIn, settles, shown } from './page.ts';

const start = './_app/immutable/entry/start.DHHfQQKe.js';
const app = './_app/immutable/entry/app.B9ysy18q.js';
const sheet = './_app/immutable/assets/2.C-1Uegrb.css';
const scripts = `<link href="${start}" rel="modulepreload">
<script>import("${start}").then(async () => { await import("${app}"); });</script>`;

test('a page with a linked stylesheet gives its scripts and that stylesheet', () => {
	expect(filesOf(`<link href="${sheet}" rel="stylesheet">${scripts}`)).toEqual({
		scripts: [start, app],
		styles: [sheet],
		styled: true,
		version: app
	});
});

test('a page with its styles written in it asks for no stylesheet', () => {
	const inlined = `<link href="${sheet}" rel="stylesheet" disabled media="(max-width: 0)">`;
	expect(filesOf(`<style>a{}</style>${inlined}${scripts}`)).toEqual({
		scripts: [start, app],
		styles: [],
		styled: true,
		version: app
	});
});

test('another page has no scripts and no styles', () => {
	expect(filesOf('<h1>Error 522</h1>')).toEqual({ scripts: [], styles: [], styled: false });
});

test('only a 200 of the right type is a good answer', () => {
	expect(answerFault({ status: 200, type: 'text/css; charset=utf-8' }, 'text/css')).toBeUndefined();
	expect(answerFault({ status: 404, type: 'text/html' }, 'text/css')).toMatch(/^answered 404/u);
	expect(answerFault({ status: 200, type: 'text/html' }, 'text/css')).toMatch(/^answered 200/u);
});

test('the page is broken at the end when each of the last polls has a fault', () => {
	const good: string[] = [];
	const bad = ['a fault'];
	expect(brokenAtEnd([bad, bad, bad, good, bad], 3)).toBe(false);
	expect(brokenAtEnd([good, bad, bad, bad], 3)).toBe(true);
	expect(brokenAtEnd([bad, good, good], 3)).toBe(false);
	expect(brokenAtEnd([], 3)).toBe(true);
});

test('a header is logged without the characters that start a workflow command', () => {
	expect(shown('##[error]text/html')).toBe('"error]text/html"');
	expect(shown(null)).toBe('"none"');
	expect(answerFault({ status: 200, type: '##[group]a' }, 'text/css')).not.toMatch(/[#[]/u);
});

test('the log from during the deploy is printed when the deploy fails too', () => {
	const steps = readFileSync('.github/workflows/checks.yml', 'utf8').split(/\n {6}- /u);
	const printing = steps.filter((step) => step.includes('cat "$RUNNER_TEMP/live.log"'));
	expect(printing).toHaveLength(1);
	expect(printing[0]).toContain(
		"if: always() && steps.secrets.outputs.ready && github.ref == 'refs/heads/main'"
	);
});

test('the hashed files a page, a script or a stylesheet names are found from where it is', () => {
	expect(
		linksIn(
			`<link href="./favicon.svg"><link href="${start}"><link href="/_app/immutable/a.json">`,
			'/'
		)
	).toEqual(['/_app/immutable/entry/start.DHHfQQKe.js', '/_app/immutable/a.json']);
	const from = '/_app/immutable/chunks/a.js';
	expect(linksIn('import"./b.js";new URL(`../assets/c.json`,x);"../../../other.js"', from)).toEqual(
		['/_app/immutable/chunks/b.js', '/_app/immutable/assets/c.json']
	);
	expect(linksIn('url(./d.woff2)format("woff2")', '/_app/immutable/assets/a.css')).toEqual([
		'/_app/immutable/assets/d.woff2'
	]);
});

const at = (name: string) => `/_app/immutable/${name}`;

const siteOf = (files: Map<string, string>) => (path: string) =>
	Promise.resolve({
		body: Buffer.from(files.get(path) ?? ''),
		fault: files.has(path) ? undefined : `${path} answered 404`
	});

test('the live files are followed to the last one, and one that is missing stops it', async () => {
	const files = new Map([
		[at('a.js'), 'import"./b.js"'],
		[at('b.js'), 'import"./a.js";import("./c.js")'],
		[at('c.js'), '']
	]);
	expect([...(await gather(siteOf(files), [at('a.js')])).keys()]).toEqual([...files.keys()]);
	files.delete(at('c.js'));
	await expect(gather(siteOf(files), [at('a.js')])).rejects.toThrow('c.js answered 404');
});

const playedBack = (rounds: string[][]) => () =>
	Promise.resolve(rounds.shift() ?? ['asked too often']);

test('the new files are ready only after enough good rounds in a row, and not after the time is up', async () => {
	const rounds = [['old'], [], [], ['old'], [], [], []];
	expect(await settles(playedBack(rounds), 3, Infinity)).toBe(true);
	expect(rounds).toEqual([]);
	expect(await settles(playedBack([[], [], []]), 3, 0)).toBe(false);
});

test('the new page is deployed after the wait, and the wait is given no secrets', () => {
	const steps = readFileSync('.github/workflows/checks.yml', 'utf8').split(/\n {6}- /u);
	const order = ['first.ts', 'deploy build-first', 'ready.ts', 'deploy build ', 'watch.ts 60'];
	const found = steps.flatMap((step) => order.filter((text) => step.includes(text)));
	expect(found).toEqual(order);
	const waiting = steps.find((step) => step.includes('ready.ts'));
	expect(waiting).not.toContain('secrets.');
	const deploying = steps.find((step) => step.includes('deploy build '));
	expect(deploying).not.toMatch(/always\(\)|continue-on-error/u);
});
