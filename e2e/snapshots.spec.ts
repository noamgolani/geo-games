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
	await expect(page.getByRole('status')).toHaveText('2.3 ק״מ, 22.1% מהעיר, 1 מתוך 5 רחובות');
	await matchesPicture(page, 'correct-guess.png');
});

test('after a wrong guess', async ({ page }) => {
	await guessStreet(page, 'אין רחוב כזה');
	await expect(page.getByLabel('שם רחוב')).toHaveValue('אין רחוב כזה');
	await matchesPicture(page, 'wrong-guess.png');
});

test('asking before showing all streets', async ({ page }) => {
	await guessStreet(page, 'דיזנגוף');
	await page.getByRole('button', { name: 'הצגת כל הרחובות' }).click();
	await expect(page.getByRole('dialog')).toBeVisible();
	await matchesPicture(page, 'reveal-question.png');
});

test('asking before starting over', async ({ page }) => {
	await guessStreet(page, 'דיזנגוף');
	await page.getByRole('button', { name: 'התחלה מחדש' }).click();
	await expect(page.getByRole('dialog')).toBeVisible();
	await matchesPicture(page, 'start-over-question.png');
});

test('after showing all streets', async ({ page }) => {
	await guessStreet(page, 'דיזנגוף');
	await page.getByRole('button', { name: 'הצגת כל הרחובות' }).click();
	await page.getByRole('button', { name: 'להציג ולסיים' }).click();
	await expect(page.getByText('המשחק נגמר · בקו מקווקו: הרחובות שלא מצאתם')).toBeFocused();
	await matchesPicture(page, 'ended.png');
});
