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

test('switching language keeps the count, flips the direction and is remembered', async ({
	page
}) => {
	await page.goto('/');
	const html = page.locator('html');
	const count = page.getByRole('status');
	await expect(html).toHaveAttribute('lang', 'he');
	await expect(html).toHaveAttribute('dir', 'rtl');
	await page.getByLabel('שם רחוב').fill('דיזנגוף');
	await page.getByLabel('שם רחוב').press('Enter');
	await expect(count).toHaveText('רחובות שנמצאו: 1');
	await page.getByRole('button', { name: 'English' }).click();
	await expect(count).toHaveText('Streets found: 1');
	await expect(html).toHaveAttribute('lang', 'en');
	await expect(html).toHaveAttribute('dir', 'ltr');
	await page.getByRole('button', { name: 'Got it' }).click();
	await expect(page.getByRole('button', { name: 'Got it' })).toBeHidden();
	await expect(page.getByLabel('Street name')).toBeFocused();
	await page.reload();
	await expect(html).toHaveAttribute('lang', 'en');
	await expect(page.getByLabel('Street name')).toBeVisible();
	await expect(page.getByRole('button', { name: 'Got it' })).toBeHidden();
});

test.describe('an English browser', () => {
	test.use({ locale: 'en-US' });

	test('opens in English, left to right', async ({ page }) => {
		await page.goto('/');
		await expect(page.locator('html')).toHaveAttribute('lang', 'en');
		await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
		await expect(page.getByRole('heading')).toHaveText('Tel Aviv by heart');
		await expect(page.getByRole('status')).toHaveText('Streets found: 0');
	});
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
	await expect(page.getByText('נתונים: עיריית תל אביב-יפו')).toBeVisible();
	await expect(page.locator('.maplibregl-canvas')).toBeAttached();
	expect(requests.filter((url) => !url.startsWith('http://localhost:4173/'))).toEqual([]);
	expect(await page.evaluate(() => document.cookie)).toBe('');
	expect(await context.cookies()).toEqual([]);
});
