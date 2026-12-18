import { expect, test } from '@playwright/test';

test('a drag on the map released over the header lets the map settle', async ({ page }) => {
	await page.goto('/');
	const map = page.locator('.map');
	await expect(map).toHaveAttribute('aria-busy', 'false');
	const from = await map.boundingBox();
	const to = await page.locator('header').boundingBox();
	if (!from || !to) throw new Error('the map or the header is not on the page');
	await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
	await page.mouse.down();
	await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 12 });
	await expect(map).toHaveAttribute('aria-busy', 'true');
	await page.mouse.up();
	await expect(map).toHaveAttribute('aria-busy', 'false', { timeout: 5000 });
});
