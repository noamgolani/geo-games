import { expect, test } from '@playwright/test';

test('naming a street raises the count', async ({ page }) => {
	await page.goto('/');
	const box = page.getByLabel('שם רחוב');
	const count = page.getByRole('status');
	await expect(count).toHaveText('רחובות שנמצאו: 0');
	await box.fill('דיזנגוף');
	await box.press('Enter');
	await expect(count).toHaveText('רחובות שנמצאו: 1');
	await box.fill('אין רחוב כזה');
	await box.press('Enter');
	await expect(count).toHaveText('רחובות שנמצאו: 1');
});

test('named streets are still named after a reload', async ({ page }) => {
	await page.goto('/');
	const box = page.getByLabel('שם רחוב');
	const count = page.getByRole('status');
	await expect(count).toHaveText('רחובות שנמצאו: 0');
	await box.fill('דיזנגוף');
	await box.press('Enter');
	await expect(count).toHaveText('רחובות שנמצאו: 1');
	await page.reload();
	await expect(page.locator('canvas')).toBeVisible();
	await expect(count).toHaveText('רחובות שנמצאו: 1');
	await box.fill('דיזנגוף');
	await box.press('Enter');
	await expect(count).toHaveText('רחובות שנמצאו: 1');
	await box.fill('אלנבי');
	await box.press('Enter');
	await expect(count).toHaveText('רחובות שנמצאו: 2');
});

test('the game runs without saving when browser storage throws', async ({ page }) => {
	await page.addInitScript(() => {
		Object.defineProperty(globalThis, 'localStorage', {
			get: () => {
				throw new DOMException('denied', 'SecurityError');
			}
		});
	});
	await page.goto('/');
	const box = page.getByLabel('שם רחוב');
	const count = page.getByRole('status');
	await expect(page.locator('canvas')).toBeVisible();
	await box.fill('דיזנגוף');
	await box.press('Enter');
	await expect(count).toHaveText('רחובות שנמצאו: 1');
	await page.reload();
	await expect(page.locator('canvas')).toBeVisible();
	await expect(count).toHaveText('רחובות שנמצאו: 0');
});
