import { expect, test } from '@playwright/test';

test('a guess entered before the street file arrives is named when it arrives', async ({
	page
}) => {
	const arrival = Promise.withResolvers<void>();
	await page.route('**/streets.json', async (route) => {
		await arrival.promise;
		await route.continue();
	});
	await page.goto('/');
	await expect(page.locator('[data-ui="en"]')).toHaveCount(0);
	const box = page.getByLabel('שם רחוב');
	await box.fill('דיזנגוף');
	await box.press('Enter');
	await expect(page.getByRole('status')).toBeEmpty();
	arrival.resolve();
	await expect(page.getByRole('status')).toHaveText('3 ק״מ, 0.4% מהעיר, 1 מתוך 2,474 רחובות');
	await expect(page.getByText('דיזנגוף · ')).toBeVisible();
});

test.describe('before the app has started', () => {
	test.use({ javaScriptEnabled: false });

	test('Enter keeps the page and the text in the box', async ({ page }) => {
		await page.goto('/');
		const box = page.getByLabel('שם רחוב');
		await box.fill('דיזנגוף');
		await box.press('Enter');
		await page.waitForTimeout(1000);
		await expect(box).toHaveValue('דיזנגוף');
		expect(page.url()).not.toContain('?');
	});
});
