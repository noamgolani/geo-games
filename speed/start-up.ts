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

export const slowLoad = async (browser: Browser, testInfo: TestInfo, visit: number) => {
	const context = await browser.newContext(testInfo.project.use);
	const page = await open(context, true);
	await page.goto('/', { timeout: 30_000 });
	await page.waitForFunction(
		() => performance.getEntriesByName('map visible').length > 0,
		undefined,
		{ timeout: 30_000 }
	);
	const marks = Object.assign(await firstMarks(page), {
		'largest-contentful-paint': await largestPaint(page)
	});
	const path = testInfo.outputPath(`timeline-${visit}.json`);
	await writeFile(path, JSON.stringify(await timeline(page), null, '\t'));
	await context.close();
	return marks;
};
