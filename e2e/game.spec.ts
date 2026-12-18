import { expect, test } from '@playwright/test';

test('naming a street raises the score', async ({ page }) => {
	await page.goto('/');
	const box = page.getByLabel('שם רחוב');
	const score = page.getByRole('status');
	await expect(score).toHaveText('0 ק״מ, 0% מהעיר, 0 מתוך 2,542 רחובות');
	await box.fill('דיזנגוף');
	await box.press('Enter');
	await expect(score).toHaveText('3 ק״מ, 0.4% מהעיר, 1 מתוך 2,542 רחובות');
	await box.fill('אין רחוב כזה');
	await box.press('Enter');
	await expect(score).toHaveText('3 ק״מ, 0.4% מהעיר, 1 מתוך 2,542 רחובות');
});
