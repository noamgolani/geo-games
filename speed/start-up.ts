import { statSync } from 'node:fs';
import { join } from 'node:path';
import type { Browser, BrowserType, Page, TestInfo } from '@playwright/test';
import { http2Site, type Encoding } from '../tools/speed/http2-site.ts';
import { loadTrace } from '../tools/speed/load-trace.ts';
import { files, firstMarks, longTasks, open } from './budget-load.ts';
import { traced } from './page.ts';
import { cpuIndex } from './measure.ts';
import { mean, median, shown } from './verdict.ts';

const timeline = async (page: Page) => ({
	marks: await page.evaluate(() =>
		performance
			.getEntriesByType('mark')
			.filter((entry) => entry instanceof PerformanceMark)
			.map(({ name, startTime, detail }) => ({ name, at: startTime, waiting: detail }))
	),
	files: await files(page),
	tasks: await longTasks(page, Infinity)
});

const watchFrames = () => {
	const seen = new Set<string>();
	const mark = (name: string, now: boolean | undefined) => {
		if (!now || seen.has(name)) return;
		seen.add(name);
		performance.mark(name);
	};
	const frame = () => {
		const mode = document.querySelector<HTMLInputElement>('input[type=checkbox]');
		const score = document.querySelector('output')?.textContent ?? '';
		mark('usable', mode?.disabled === false);
		mark('hard mode ready', document.querySelector('.map') !== null);
		mark('guess scored', / [1-9]\d* מתוך /u.test(score));
		mark('canvas', (document.querySelector('canvas')?.width ?? 0) > 0);
		requestAnimationFrame(frame);
	};
	requestAnimationFrame(frame);
};

const marked = (page: Page, name: string) =>
	page.waitForFunction((mark) => performance.getEntriesByName(mark).length > 0, name, {
		timeout: 30_000
	});

const typeWhenUsable = async (page: Page) => {
	await marked(page, 'usable');
	const box = page.getByLabel('שם רחוב');
	await box.fill('דיזנגוף');
	await box.press('Enter');
	await marked(page, 'guess scored');
};

const overHttp2 = async <Result>(
	chromium: BrowserType,
	encoding: Encoding,
	visit: (browser: Browser, address: string, workers: () => number) => Promise<Result>
) => {
	const site = await http2Site('build', encoding);
	const browser = await chromium.launch({
		args: [`--ignore-certificate-errors-spki-list=${site.keyHash}`]
	});
	const workers = () => site.asked.filter(({ path }) => path.includes('/workers/')).length;
	try {
		return await visit(browser, site.address, workers);
	} finally {
		await browser.close();
		site.close();
		const protocols = [...new Set(site.asked.map(({ protocol }) => protocol))];
		console.log(JSON.stringify({ encoding, protocols, requests: site.asked.length }));
	}
};

const runnerIndex = 1800;
const slowedIndex = 575;
const visits = 8;

const watchTyping = () => {
	addEventListener(
		'keydown',
		({ key, timeStamp }) => {
			if (key !== 'Enter') return;
			performance.mark('enter sent', { startTime: timeStamp });
			performance.mark('enter handled');
		},
		{ capture: true }
	);
	new MutationObserver((_, observer) => {
		if (!document.querySelector('.map')) return;
		performance.mark('shapes unpacked');
		observer.disconnect();
	}).observe(document, { subtree: true, childList: true });
};

const indexAt = async (browser: Browser, rate: number) => {
	const context = await browser.newContext();
	const page = await context.newPage();
	const cdp = await context.newCDPSession(page);
	await cdp.send('Emulation.setCPUThrottlingRate', { rate });
	const found = await Array.fromAsync([1, 2, 3], () => cpuIndex(page));
	await context.close();
	return median(found);
};

const guessVisit = async (browser: Browser, testInfo: TestInfo, baseURL: string, rate: number) => {
	const context = await browser.newContext({ ...testInfo.project.use, baseURL });
	const page = await open(context, true, rate);
	await page.addInitScript(watchFrames);
	await page.addInitScript(watchTyping);
	const asked: { path: string; at: number }[] = [];
	page.on('request', (request) =>
		asked.push({ path: new URL(request.url()).pathname, at: Date.now() })
	);
	return {
		page,
		libraryAsked: () => {
			const library = asked.find(
				({ path }) => path.endsWith('.js') && statSync(join('build', path)).size > 500_000
			);
			return (library?.at ?? Infinity) - (asked[0]?.at ?? 0);
		},
		go: async () => {
			await page.goto('/', { waitUntil: 'commit' });
			await typeWhenUsable(page);
			await marked(page, 'shapes unpacked');
		}
	};
};

const timedGuess = async (visit: Awaited<ReturnType<typeof guessVisit>>, label: string) => {
	await visit.go();
	const marks = await firstMarks(visit.page);
	const streets = (await files(visit.page)).find(({ path }) => path.includes('/streets.'));
	await visit.page.context().close();
	const at = (name: string) => marks[name] ?? Infinity;
	const guess = {
		accepted: at('can guess'),
		sent: at('enter sent'),
		handled: at('enter handled'),
		libraryAsked: visit.libraryAsked(),
		streetsEnd: streets?.end ?? Infinity,
		unpacked: at('shapes unpacked'),
		scored: at('guess scored')
	};
	const side = guess.handled < guess.unpacked ? 'before' : 'after';
	console.log(
		`GUESS ${label} | ${Object.entries(guess)
			.map(([name, time]) => `${name} ${Math.round(time)}`)
			.join(', ')}, typing landed ${side} the shapes`
	);
	return { ...guess, before: side === 'before' };
};

const range = (name: string, times: number[]) => {
	const sorted = times.toSorted((a, b) => a - b);
	return [
		shown(`${name}, median (ms)`, mean(sorted.slice(visits / 2 - 1, visits / 2 + 1))),
		shown(`${name}, lowest (ms)`, sorted[0] ?? Infinity),
		shown(`${name}, highest (ms)`, sorted.at(-1) ?? Infinity)
	];
};

const guessRows = (guesses: Awaited<ReturnType<typeof timedGuess>>[]) => [
	shown(
		'Pages where the typing landed before the shapes',
		guesses.filter(({ before }) => before).length
	),
	...range(
		'Typed guess scored',
		guesses.map(({ scored }) => scored)
	),
	...range(
		'Guess accepted',
		guesses.map(({ accepted }) => accepted)
	),
	...range(
		'Scored after accepted',
		guesses.map(({ scored, accepted }) => scored - accepted)
	),
	...range(
		'streets.json end',
		guesses.map(({ streetsEnd }) => streetsEnd)
	),
	...range(
		'Map library asked for',
		guesses.map(({ libraryAsked }) => libraryAsked)
	),
	...range(
		'Shapes unpacked',
		guesses.map(({ unpacked }) => unpacked)
	)
];

export const http2Guesses = (chromium: BrowserType, testInfo: TestInfo) =>
	overHttp2(chromium, 'br', async (browser, address) => {
		const index = await indexAt(browser, 1);
		const firstRate = Math.max(1, (4 * index) / runnerIndex);
		const firstSlowed = await indexAt(browser, firstRate);
		const rate = Math.max(1, (firstRate * firstSlowed) / slowedIndex);
		const slowed = await indexAt(browser, rate);
		const visitOnce = () => guessVisit(browser, testInfo, address, rate);
		await timedGuess(await visitOnce(), 'warm-up, not counted');
		const guesses = await Array.fromAsync(Array.from({ length: visits }).keys(), async (visit) =>
			timedGuess(await visitOnce(), `page ${visit + 1}`)
		);
		const traceVisit = await visitOnce();
		const events = await traced(
			traceVisit.page,
			testInfo.outputPath('trace-guess-scored.json'),
			traceVisit.go
		);
		const { marks, files: sent } = await timeline(traceVisit.page);
		const lines = loadTrace(events, sent, marks, 'can guess', 'guess scored');
		console.log(lines.map((line) => `TRACE ${line}`).join('\n'));
		return [
			shown('Runner CPU index, not slowed', index),
			shown('Times slower, first try', firstRate),
			shown('Runner CPU index at the first try', firstSlowed),
			shown('Times slower, used', rate),
			shown('Runner CPU index as used, 575 wanted', slowed),
			...guessRows(guesses)
		];
	});
