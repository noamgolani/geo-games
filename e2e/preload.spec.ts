import { expect, test } from '@playwright/test';

test('the places and landmarks are preloaded and downloaded once', async ({ page }) => {
	const downloads: string[] = [];
	await page.route(/\/(?:places|landmarks)\.json$/u, async (route) => {
		downloads.push(new URL(route.request().url()).pathname);
		await route.continue();
	});
	await page.goto('/');
	const map = page.locator('.map');
	await expect(map).toHaveClass(/sea/u, { timeout: 15_000 });
	await expect(map).toHaveAttribute('aria-busy', 'false', { timeout: 15_000 });
	await expect(page.locator('link[rel="preload"][as="fetch"]')).toHaveCount(4);
	expect(downloads.toSorted()).toEqual(['/landmarks.json', '/places.json']);
});

test('the map library is asked for before the map is on the page', async ({ page }) => {
	await page.goto('/');
	await expect(page.locator('.map')).toHaveAttribute('aria-busy', 'false', { timeout: 15_000 });
	const asked = await page.evaluate(() => {
		const files = performance
			.getEntriesByType('resource')
			.filter((entry) => entry instanceof PerformanceResourceTiming);
		const library = files.find(
			({ name, decodedBodySize }) => name.includes('/chunks/') && decodedBodySize > 500_000
		);
		const worker = files.find(({ name }) => name.includes('/workers/'));
		return { library: library?.startTime ?? Infinity, worker: worker?.startTime ?? 0 };
	});
	expect(asked.library).toBeLessThan(asked.worker);
});
