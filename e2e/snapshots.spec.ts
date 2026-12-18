import { expect, test, type Page } from '@playwright/test';

const guessStreet = async (page: Page, name: string) => {
	await page.getByLabel('שם רחוב').fill(name);
	await page.getByLabel('שם רחוב').press('Enter');
};

const matchesPicture = async (page: Page, name: string) => {
	await expect(page.locator('.map')).toHaveAttribute('aria-busy', 'false');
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

test('after the how to play note is dismissed', async ({ page }) => {
	await page.getByRole('button', { name: 'הבנתי' }).click();
	await expect(page.getByRole('button', { name: 'הבנתי' })).toBeHidden();
	await matchesPicture(page, 'note-dismissed.png');
});

test.describe('an English browser', () => {
	test.use({ locale: 'en-US' });

	test('first visit in English', async ({ page }) => {
		await expect(page.getByRole('heading')).toHaveText('Tel Aviv by heart');
		await matchesPicture(page, 'first-visit-english.png');
	});
});
