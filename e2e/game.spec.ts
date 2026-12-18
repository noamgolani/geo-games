import { expect, test } from '@playwright/test';

test('naming streets raises the score and a wrong guess clears the box', async ({ page }) => {
	await page.goto('/');
	const box = page.getByLabel('שם רחוב');
	const score = page.getByRole('status');
	await expect(score).toHaveText('0 ק״מ, 0% מהעיר, 0 מתוך 2,474 רחובות');
	await box.fill('דיזנגוף');
	await box.press('Enter');
	await expect(score).toHaveText('3 ק״מ, 0.4% מהעיר, 1 מתוך 2,474 רחובות');
	await expect(page.getByText('דיזנגוף · ')).toBeVisible();
	await box.fill('שדרות רוטשילד');
	await box.press('Enter');
	await expect(score).toHaveText('4.6 ק״מ, 0.6% מהעיר, 2 מתוך 2,474 רחובות');
	await box.fill('רחוב דיזנגוף');
	await box.press('Enter');
	await expect(page.getByText('כבר מצאתם את דיזנגוף')).toBeVisible();
	await expect(score).toHaveText('4.6 ק״מ, 0.6% מהעיר, 2 מתוך 2,474 רחובות');
	await box.fill('אין רחוב כזה');
	await box.press('Enter');
	await expect(page.getByText('אין רחוב בשם הזה')).toBeVisible();
	await expect(box).toHaveValue('');
	await expect(box).toBeFocused();
	await expect(score).toHaveText('4.6 ק״מ, 0.6% מהעיר, 2 מתוך 2,474 רחובות');
});

test('named streets are still named after a reload', async ({ page }) => {
	await page.goto('/');
	const box = page.getByLabel('שם רחוב');
	const count = page.getByRole('status');
	await expect(count).toHaveText('0 ק״מ, 0% מהעיר, 0 מתוך 2,474 רחובות');
	await box.fill('דיזנגוף');
	await box.press('Enter');
	await expect(count).toHaveText('3 ק״מ, 0.4% מהעיר, 1 מתוך 2,474 רחובות');
	await page.reload();
	await expect(page.locator('canvas')).toBeVisible();
	await expect(count).toHaveText('3 ק״מ, 0.4% מהעיר, 1 מתוך 2,474 רחובות');
	await box.fill('דיזנגוף');
	await box.press('Enter');
	await expect(count).toHaveText('3 ק״מ, 0.4% מהעיר, 1 מתוך 2,474 רחובות');
	await box.fill('אלנבי');
	await box.press('Enter');
	await expect(count).toHaveText('4.8 ק״מ, 0.6% מהעיר, 2 מתוך 2,474 רחובות');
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
	await expect(count).toHaveText('3 ק״מ, 0.4% מהעיר, 1 מתוך 2,474 רחובות');
	await page.reload();
	await expect(page.locator('canvas')).toBeVisible();
	await expect(count).toHaveText('0 ק״מ, 0% מהעיר, 0 מתוך 2,474 רחובות');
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

test('the map works and names streets when the place files are missing', async ({ page }) => {
	const errors: string[] = [];
	page.on('pageerror', (error) => errors.push(error.message));
	await page.route('**/places.json', (route) => route.fulfill({ status: 404 }));
	await page.route('**/landmarks.json', (route) => route.fulfill({ status: 404 }));
	await page.goto('/');
	await expect(page.locator('.map')).toHaveAttribute('aria-busy', 'false');
	await expect(page.locator('.map')).not.toHaveClass(/sea/u);
	const box = page.getByLabel('שם רחוב');
	await box.fill('דיזנגוף');
	await box.press('Enter');
	await expect(page.getByRole('status').first()).toContainText('1 מתוך');
	expect(errors).toEqual([]);
});
