import { expect, test, type Page } from '@playwright/test';

const guessStreet = async (page: Page, name: string) => {
	await page.getByLabel('שם רחוב').fill(name);
	await page.getByLabel('שם רחוב').press('Enter');
};

const matchesPicture = async (page: Page, name: string) => {
	await expect(page.locator('.map')).toHaveAttribute('aria-busy', 'false');
	await page.evaluate(async () => {
		await document.fonts.ready;
	});
	await expect(page).toHaveScreenshot(name);
};

test.beforeEach(async ({ page }) => {
	await page.route('**/streets.json', (route) =>
		route.fulfill({ path: 'src/lib/sample-streets.json' })
	);
	await page.goto('/');
	await expect(page.locator('.map')).toHaveAttribute('aria-busy', 'false');
});

test('first visit', async ({ page }) => {
	await matchesPicture(page, 'first-visit.png');
});

test('after a correct guess', async ({ page }) => {
	await guessStreet(page, 'דיזנגוף');
	await expect(page.getByRole('status')).toHaveText('רחובות שנמצאו: 1');
	await matchesPicture(page, 'correct-guess.png');
});

test('after a wrong guess', async ({ page }) => {
	await guessStreet(page, 'אין רחוב כזה');
	await expect(page.getByLabel('שם רחוב')).toHaveValue('אין רחוב כזה');
	await matchesPicture(page, 'wrong-guess.png');
});
