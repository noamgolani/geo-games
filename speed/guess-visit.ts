import { statSync } from 'node:fs';
import { join } from 'node:path';
import type { Browser, BrowserType, Page, TestInfo } from '@playwright/test';
import { http2Site } from '../tools/speed/http2-site.ts';
import { files, longTasks, open } from './budget-load.ts';
import { cpuIndex } from './measure.ts';
import { type Moment, typeInPage, watchLibrary } from './type-in-page.ts';
import { median, shown } from './verdict.ts';

export const timeline = async (page: Page) => ({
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

export const marked = (page: Page, name: string) =>
	page.waitForFunction((mark) => performance.getEntriesByName(mark).length > 0, name, {
		timeout: 30_000
	});

export const overHttp2 = async <Result>(
	chromium: BrowserType,
	folder: string,
	visit: (browser: Browser, address: string, workers: () => number) => Promise<Result>
) => {
	const site = await http2Site(folder, 'br');
	const browser = await chromium.launch({
		args: [`--ignore-certificate-errors-spki-list=${site.keyHash}`]
	});
	const workers = () => site.asked.filter(({ path }) => path.includes('-gl-worker.')).length;
	try {
		return await visit(browser, site.address, workers);
	} finally {
		await browser.close();
		site.close();
		const protocols = [...new Set(site.asked.map(({ protocol }) => protocol))];
		console.log(JSON.stringify({ folder, protocols, requests: site.asked.length }));
	}
};

const runnerIndex = 1800;
const slowedIndex = 575;

const indexAt = async (browser: Browser, rate: number) => {
	const context = await browser.newContext();
	const page = await context.newPage();
	const cdp = await context.newCDPSession(page);
	await cdp.send('Emulation.setCPUThrottlingRate', { rate });
	const found = await Array.fromAsync([1, 2, 3], () => cpuIndex(page));
	await context.close();
	return median(found);
};

export type Build = { name: string; folder: string; browser: Browser; address: string };

export const guessVisit = async (
	{ browser, address, folder }: Build,
	testInfo: TestInfo,
	rate: number,
	moment: Moment
) => {
	const context = await browser.newContext({ ...testInfo.project.use, baseURL: address });
	const page = await open(context, true, rate);
	await page.addInitScript(watchFrames);
	await page.addInitScript(typeInPage, moment);
	await page.addInitScript(watchLibrary);
	const asked: { path: string; at: number }[] = [];
	page.on('request', (request) =>
		asked.push({ path: new URL(request.url()).pathname, at: Date.now() })
	);
	return {
		page,
		mapAsked: () =>
			asked
				.filter(
					({ path }) =>
						path.endsWith('.js') &&
						(path.includes('/workers/') || statSync(join(folder, path)).size > 500_000)
				)
				.map(({ path, at }) => ({ path, at: at - (asked[0]?.at ?? 0) })),
		go: async () => {
			await page.goto('/', { waitUntil: 'commit' });
			await marked(page, 'guess scored');
			await marked(page, 'shapes unpacked');
		}
	};
};

export const slowedRate = async (browser: Browser) => {
	const index = await indexAt(browser, 1);
	const firstRate = Math.max(1, (4 * index) / runnerIndex);
	const rate = Math.max(1, (firstRate * (await indexAt(browser, firstRate))) / slowedIndex);
	return {
		rate,
		rows: [
			shown('Runner CPU index, not slowed', index),
			shown('Times slower, used', rate),
			shown('Runner CPU index as used, 575 wanted', await indexAt(browser, rate))
		]
	};
};
