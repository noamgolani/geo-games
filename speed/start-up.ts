import { writeFile } from 'node:fs/promises';
import type { Browser, BrowserType, Page, TestInfo } from '@playwright/test';
import { http2Site, type Encoding } from '../tools/speed/http2-site.ts';
import { loadTrace } from '../tools/speed/load-trace.ts';
import { scriptTimeMs } from '../tools/speed/script-time.ts';
import { files, firstMarks, longTasks, open } from './budget-load.ts';
import { mapIdle, traced } from './page.ts';
import { mean, shown } from './verdict.ts';

export const startUp = async (page: Page, path: string) => {
	await page.addInitScript(() => {
		performance.mark('page start');
		new MutationObserver((changes, observer) => {
			if (
				changes.some(
					({ target }) => target instanceof Element && target.matches('.map[aria-busy="false"]')
				)
			) {
				performance.mark('map idle');
				observer.disconnect();
			}
		}).observe(document, { subtree: true, attributes: true, attributeFilter: ['aria-busy'] });
	});
	const events = await traced(page, path, async () => {
		await page.goto('/');
		await page.evaluate(mapIdle);
	});
	await page.context().close();
	return scriptTimeMs(events, 'page start', 'map idle');
};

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

const largestPaint = (page: Page) =>
	page.evaluate(
		() =>
			new Promise<number>((done) => {
				new PerformanceObserver((list) => {
					done(list.getEntries().at(-1)?.startTime ?? Infinity);
				}).observe({ type: 'largest-contentful-paint', buffered: true });
				setTimeout(done, 1000, Infinity);
			})
	);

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

export const typedGuess = async (
	browser: Browser,
	testInfo: TestInfo,
	baseURL = testInfo.project.use.baseURL
) => {
	const context = await browser.newContext({ ...testInfo.project.use, baseURL });
	const page = await open(context, true);
	await page.addInitScript(watchFrames);
	await page.goto('/', { waitUntil: 'commit' });
	await typeWhenUsable(page);
	const marks = await firstMarks(page);
	await context.close();
	return marks;
};

export const slowLoad = async (
	browser: Browser,
	testInfo: TestInfo,
	visit: number,
	baseURL = testInfo.project.use.baseURL
) => {
	const context = await browser.newContext({ ...testInfo.project.use, baseURL });
	const page = await open(context, true);
	await page.addInitScript(watchFrames);
	await page.goto('/', { timeout: 30_000 });
	await marked(page, 'map visible');
	const streets = (await files(page)).find(({ path }) => path.includes('/streets.'));
	const marks = Object.assign(await firstMarks(page), {
		'largest-contentful-paint': await largestPaint(page),
		'streets end': streets?.end
	});
	const path = testInfo.outputPath(`timeline-${visit}.json`);
	await writeFile(path, JSON.stringify(await timeline(page), null, '\t'));
	await context.close();
	return marks;
};

const http2Marks = [
	['First text painted', 'first-contentful-paint'],
	['Largest text painted', 'largest-contentful-paint'],
	['A guess is accepted', 'can guess'],
	['Map visible with its streets', 'map visible'],
	['Usable', 'usable'],
	['streets.json end', 'streets end'],
	['Hard mode ready', 'hard mode ready'],
	['Canvas', 'canvas']
] as const;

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

export const http2Rows = async (chromium: BrowserType, testInfo: TestInfo) => {
	const brotli = await overHttp2(chromium, 'br', async (browser, address, workers) => {
		const first = await slowLoad(browser, testInfo, 1, address);
		const firstWorkers = workers();
		const second = await slowLoad(browser, testInfo, 2, address);
		return {
			pages: [first, second],
			workers: [firstWorkers, workers() - firstWorkers],
			typed: await typedGuess(browser, testInfo, address)
		};
	});
	const gzip = await overHttp2(chromium, 'gzip', async (browser, address, workers) => ({
		pages: [await slowLoad(browser, testInfo, 3, address)],
		workers: [workers()]
	}));
	const rows = (name: string, { pages, workers }: Pick<typeof brotli, 'pages' | 'workers'>) => [
		...http2Marks.map(([figure, mark]) =>
			shown(`${name}: ${figure} (ms)`, mean(pages.map((marks) => marks[mark] ?? Infinity)))
		),
		...workers.map((count, index) =>
			shown(`${name}: map worker downloads, page ${index + 1}`, count)
		)
	];
	return [
		...rows('Brotli, mean of 2 pages', brotli),
		shown('Brotli: typed guess scored (ms)', brotli.typed['guess scored'] ?? Infinity),
		...rows('gzip, 1 page', gzip)
	];
};

const traceVisit = async (
	browser: Browser,
	testInfo: TestInfo,
	baseURL: string,
	last: 'map visible' | 'guess scored'
) => {
	const context = await browser.newContext({ ...testInfo.project.use, baseURL });
	const page = await open(context, true);
	await page.addInitScript(watchFrames);
	const path = testInfo.outputPath(`trace-${last.replace(' ', '-')}.json`);
	const events = await traced(page, path, async () => {
		await page.goto('/', { waitUntil: 'commit' });
		await (last === 'guess scored' ? typeWhenUsable(page) : marked(page, last));
	});
	const { marks, files: sent } = await timeline(page);
	const lines = loadTrace(events, sent, marks, 'can guess', last);
	console.log(lines.map((line) => `TRACE ${last} | ${line}`).join('\n'));
	await context.close();
};

export const http2Traces = (chromium: BrowserType, testInfo: TestInfo) =>
	overHttp2(chromium, 'br', async (browser, address) => {
		await traceVisit(browser, testInfo, address, 'map visible');
		await traceVisit(browser, testInfo, address, 'guess scored');
	});
