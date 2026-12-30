import { expect, test } from '@playwright/test';
import { mapIdle } from './page.ts';
import { atMost, verdict } from './verdict.ts';

const layoutShift = () =>
	new Promise<number>((done) => {
		const seen: PerformanceEntry[] = [];
		const observer = new PerformanceObserver((list) => {
			seen.push(...list.getEntries());
		});
		observer.observe({ type: 'layout-shift', buffered: true });
		setTimeout(() => {
			observer.disconnect();
			const shifts = seen as (PerformanceEntry & { value: number })[];
			done(shifts.reduce((sum, shift) => sum + shift.value, 0));
		}, 300);
	});

for (const { locale, language } of [
	{ locale: 'he-IL', language: 'Hebrew' },
	{ locale: 'en-US', language: 'English' }
])
	for (const dismissed of [false, true]) {
		const title = `Layout shift on load, ${language}, note ${dismissed ? 'dismissed' : 'shown'}`;
		test(title, async ({ browser }, testInfo) => {
			const context = await browser.newContext({ ...testInfo.project.use, locale });
			const page = await context.newPage();
			if (dismissed) await page.addInitScript(() => localStorage.setItem('note', 'dismissed'));
			await page.route('**/streets.*.json', async (route) => {
				await page.waitForFunction(
					() => performance.getEntriesByName('first-contentful-paint').length > 0
				);
				await route.continue();
			});
			await page.goto('/');
			await page.evaluate(mapIdle);
			await expect(page.locator('.note')).toBeVisible({ visible: !dismissed });
			await verdict(title, [
				atMost('Cumulative layout shift', await page.evaluate(layoutShift), 0.01, true)
			]);
		});
	}
