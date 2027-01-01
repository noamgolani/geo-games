import { writeFile } from 'node:fs/promises';
import type { Browser, Page, TestInfo } from '@playwright/test';
import { scriptTimeMs } from '../tools/speed/script-time.ts';
import { files, firstMarks, longTasks, open } from './budget-load.ts';
import { mapIdle, traced } from './page.ts';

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

export const typedGuess = async (browser: Browser, testInfo: TestInfo) => {
	const context = await browser.newContext(testInfo.project.use);
	const page = await open(context, true);
	await page.addInitScript(watchFrames);
	await page.goto('/', { waitUntil: 'commit' });
	await marked(page, 'usable');
	const box = page.getByLabel('שם רחוב');
	await box.fill('דיזנגוף');
	await box.press('Enter');
	await marked(page, 'guess scored');
	const marks = await firstMarks(page);
	await context.close();
	return marks;
};

export const slowLoad = async (browser: Browser, testInfo: TestInfo, visit: number) => {
	const context = await browser.newContext(testInfo.project.use);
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
