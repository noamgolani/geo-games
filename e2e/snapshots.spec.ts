import { expect, test, type Page } from '@playwright/test';

const guessStreet = async (page: Page, name: string) => {
	await page.getByLabel('שם רחוב').fill(name);
	await page.getByLabel('שם רחוב').press('Enter');
};

const matchesPicture = async (page: Page, name: string) => {
	await expect(page.locator('.map')).toHaveAttribute('aria-busy', 'false');
	const fonts = await page.evaluate(async () => {
		const faces = await Promise.all([...document.fonts].map((face) => face.load()));
		await document.fonts.ready;
		return faces.map((face) => `${face.family} ${face.weight} ${face.status}`);
	});
	expect(fonts.length).toBeGreaterThan(0);
	expect(fonts.filter((face) => !face.endsWith('loaded'))).toEqual([]);
	await expect(page).toHaveScreenshot(name);
};

test.beforeEach(async ({ page }) => {
	await page.emulateMedia({ reducedMotion: 'reduce' });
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
	await expect(page.getByRole('status')).toHaveText('2.3 ק״מ, 12.9% מהעיר, 1 מתוך 15 רחובות');
	await page.waitForTimeout(2500);
	await matchesPicture(page, 'correct-guess.png');
});

test('after a wrong guess', async ({ page }) => {
	await guessStreet(page, 'אין רחוב כזה');
	await expect(page.getByText('אין רחוב בשם הזה')).toBeVisible();
	await expect(page.getByLabel('שם רחוב')).toHaveValue('');
	await matchesPicture(page, 'wrong-guess.png');
});

test('after the how to play note is dismissed', async ({ page }) => {
	await page.getByRole('button', { name: 'הבנתי' }).click();
	await expect(page.getByRole('button', { name: 'הבנתי' })).toBeHidden();
	await matchesPicture(page, 'note-dismissed.png');
});

const shareMatchesPicture = async (page: Page, name: string, picture: string) => {
	await page.getByRole('button', { name }).click();
	const dialog = page.getByRole('dialog');
	await expect(dialog.getByRole('img')).toHaveJSProperty('complete', true);
	await page.evaluate(async () => {
		await document.fonts.ready;
	});
	await expect(dialog).toHaveScreenshot(picture);
};

test('the share fallback', async ({ page }) => {
	await guessStreet(page, 'דיזנגוף');
	await shareMatchesPicture(page, 'שיתוף', 'share-fallback.png');
});

test.describe('an English browser', () => {
	test.use({ locale: 'en-US' });

	test('the share fallback in English', async ({ page }) => {
		await page.getByLabel('Street name').fill('דיזנגוף');
		await page.getByLabel('Street name').press('Enter');
		await shareMatchesPicture(page, 'Share', 'share-fallback-english.png');
	});

	test('first visit in English', async ({ page }) => {
		await expect(page.getByRole('heading')).toHaveText('Tel Aviv by heart');
		await matchesPicture(page, 'first-visit-english.png');
	});
});
