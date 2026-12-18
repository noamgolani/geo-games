import { expect, test } from '@playwright/test';

test('naming a street raises the count', async ({ page }) => {
	await page.goto('/');
	const box = page.getByLabel('שם רחוב');
	const count = page.getByRole('status');
	await expect(count).toHaveText('רחובות שנמצאו: 0');
	await box.fill('דיזנגוף');
	await box.press('Enter');
	await expect(count).toHaveText('רחובות שנמצאו: 2');
	await box.fill('אין רחוב כזה');
	await box.press('Enter');
	await expect(count).toHaveText('רחובות שנמצאו: 2');
});
