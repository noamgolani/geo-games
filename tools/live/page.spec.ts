import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { answerFault, brokenAtEnd, filesOf, shown } from './page.ts';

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
