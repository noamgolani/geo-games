import { expect, test } from '@playwright/test';

test('naming a street raises the count', async ({ page }) => {
	await page.goto('/');
	const box = page.getByLabel('שם רחוב');
	const count = page.getByRole('status');
	await expect(count).toHaveText('רחובות שנמצאו: 0');
	await box.fill('דיזנגוף');
	await box.press('Enter');
	await expect(count).toHaveText('רחובות שנמצאו: 1');
	await expect(page.getByText('דיזנגוף · ')).toBeVisible();
	await box.fill('שדרות רוטשילד');
	await box.press('Enter');
	await expect(count).toHaveText('רחובות שנמצאו: 2');
	await box.fill('רחוב דיזנגוף');
	await box.press('Enter');
	await expect(page.getByText('כבר מצאתם את דיזנגוף')).toBeVisible();
	await expect(count).toHaveText('רחובות שנמצאו: 2');
	await box.fill('אין רחוב כזה');
	await box.press('Enter');
	await expect(page.getByText('אין רחוב בשם הזה')).toBeVisible();
	await expect(box).toHaveValue('');
	await expect(box).toBeFocused();
	await expect(count).toHaveText('רחובות שנמצאו: 2');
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

test('the data credit shows and the visit is not counted off the live site', async ({
	context,
	page
}) => {
	const requests: string[] = [];
	page.on('request', (request) => requests.push(request.url()));
	await page.goto('/');
	await expect(page.getByText(/^נתוני הרחובות: /u)).toBeVisible();
	await expect(page.locator('.maplibregl-canvas')).toBeAttached();
	expect(requests.filter((url) => !url.startsWith('http://localhost:4173/'))).toEqual([]);
	expect(await page.evaluate(() => document.cookie)).toBe('');
	expect(await context.cookies()).toEqual([]);
});
