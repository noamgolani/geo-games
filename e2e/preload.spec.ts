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
