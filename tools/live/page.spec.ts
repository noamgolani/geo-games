import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { answerFault, brokenAtEnd, filesOf, namedIn, placeOf, settles, shown } from './page.ts';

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

test('two pages are the same version when they name the same hashed files in the same order', () => {
	expect(namedIn(`${scripts}<script src="https://counter.test/a.js"></script>`)).toBe(
		namedIn(scripts)
	);
	expect(namedIn(scripts.replace('B9ysy18q', 'C0000000'))).not.toBe(namedIn(scripts));
});

const markerOf = (commit: string) => `{"version":"${commit}"}`;

test('the live version is built again only when it is one commit of main that is not newer', () => {
	const [older, here, newer] = ['a', 'b', 'c'].map((letter) => letter.repeat(40));
	const place = (...markers: string[]) => placeOf(markers, [here, older], [newer, here, older]);
	expect(place(markerOf(older), markerOf(older))).toEqual({ commit: older, place: 'here' });
	expect(place(markerOf(newer), markerOf(newer))).toEqual({ commit: newer, place: 'newer' });
	const unknown = { place: 'unknown' };
	expect(place(markerOf(older), markerOf(here))).toEqual(unknown);
	expect(place(markerOf('d'.repeat(40)), markerOf('d'.repeat(40)))).toEqual(unknown);
	expect(place(markerOf('1798659972859'), markerOf('1798659972859'))).toEqual(unknown);
	expect(place('answered 404', 'answered 404')).toEqual(unknown);
	expect(place(`${markerOf(older)}\ncommit=x`, `${markerOf(older)}\ncommit=x`)).toEqual(unknown);
});

const playedBack = (rounds: string[][]) => () =>
	Promise.resolve(rounds.shift() ?? ['asked too often']);

test('the new files are ready only after enough good rounds in a row, and not after the time is up', async () => {
	const rounds = [['old'], [], [], ['old'], [], [], []];
	expect(await settles(playedBack(rounds), 3, Infinity)).toBe(true);
	expect(rounds).toEqual([]);
	expect(await settles(playedBack([[], [], []]), 3, 0)).toBe(false);
});

test('the new page is deployed after the wait, and only deploys are given the token', () => {
	const steps = readFileSync('.github/workflows/checks.yml', 'utf8').split(/\n {6}- /u);
	const order = [
		'live.ts',
		'first.ts',
		'deploy ../build-first',
		'ready.ts',
		'deploy ../build ',
		'watch.ts 60'
	];
	const found = steps
		.slice(steps.findIndex((step) => step.includes('watch.ts 240')) - 1)
		.flatMap((step) => order.filter((text) => step.includes(text)));
	expect(found).toEqual(order);
	const given = steps.filter((step) => step.includes('{{ secrets.CLOUDFLARE_API_TOKEN }}'));
	expect(given.map((step) => /deploy \.\.\/build(?:-first)? /u.exec(step)?.[0])).toEqual([
		'deploy ../build-first ',
		'deploy ../build '
	]);
	expect(given.filter((step) => step.includes('working-directory: server\n'))).toEqual(given);
	expect(given.join('\n')).not.toMatch(/always\(\)|continue-on-error/u);
});

test('deploys to the live site wait for each other and are never cut off', () => {
	const workflow = readFileSync('.github/workflows/checks.yml', 'utf8');
	expect(workflow).toContain(`concurrency:
  group: checks-\${{ github.ref }}
  cancel-in-progress: \${{ github.ref != 'refs/heads/main' }}`);
});

test('main is fetched again before the live commit is looked up, and a tag never deploys', () => {
	const workflow = readFileSync('.github/workflows/checks.yml', 'utf8');
	const looks = workflow.split('node tools/live/live.ts').slice(0, -1);
	expect(looks).toHaveLength(2);
	for (const before of looks)
		expect(
			before.endsWith('git fetch origin +refs/heads/main:refs/remotes/origin/main\n          ')
		).toBe(true);
	expect(workflow).toContain("github.head_ref != 'main' && !startsWith(github.ref, 'refs/tags/')");
});
