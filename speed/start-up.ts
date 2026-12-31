import type { Browser, Page, TestInfo } from '@playwright/test';
import { scriptTimeMs } from '../tools/speed/script-time.ts';
import { firstMarks, open } from './budget-load.ts';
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

export const slowLoad = async (browser: Browser, testInfo: TestInfo) => {
	const context = await browser.newContext(testInfo.project.use);
	const page = await open(context, true);
	await page.goto('/', { timeout: 30_000 });
	await page.waitForFunction(
		() => performance.getEntriesByName('map visible').length > 0,
		undefined,
		{ timeout: 30_000 }
	);
	const marks = await firstMarks(page);
	await context.close();
	return marks;
};
