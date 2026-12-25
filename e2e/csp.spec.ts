import { expect, test } from '@playwright/test';

test('the page loads, draws the map, takes a guess and shares with no console errors', async ({
	page
}) => {
	const errors: string[] = [];
	page.on('console', (message) => {
		if (message.type() === 'error') errors.push(message.text());
	});
	page.on('pageerror', (error) => errors.push(error.message));
	await page.goto('/');
	await expect(page.locator('meta[http-equiv="content-security-policy"]')).toHaveAttribute(
		'content',
		/default-src 'self'/u
	);
	await expect(page.locator('canvas.maplibregl-canvas')).toBeVisible();
	const box = page.getByLabel('שם רחוב');
	await box.fill('דיזנגוף');
	await box.press('Enter');
	await expect(page.getByRole('status')).toHaveText('3 ק״מ, 0.4% מהעיר, 1 מתוך 2,445 רחובות');
	await expect(page.locator('.map')).toHaveAttribute('aria-busy', 'false', { timeout: 15_000 });
	await page.getByRole('button', { name: 'שיתוף' }).click();
	await expect(page.getByRole('dialog').getByRole('img')).toHaveJSProperty('complete', true);
	expect(errors).toEqual([]);
});
