import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';

test('naming streets raises the score and a wrong guess clears the box', async ({ page }) => {
	await page.goto('/');
	const box = page.getByLabel('שם רחוב');
	const score = page.getByRole('status');
	await expect(score).toHaveText('0 ק״מ, 0% מהעיר, 0 מתוך 2,445 רחובות');
	await box.fill('דיזנגוף');
	await box.press('Enter');
	await expect(score).toHaveText('3 ק״מ, 0.4% מהעיר, 1 מתוך 2,445 רחובות');
	await expect(page.getByText('דיזנגוף · ')).toBeVisible();
	await box.fill('שדרות רוטשילד');
	await box.press('Enter');
	await expect(score).toHaveText('4.6 ק״מ, 0.6% מהעיר, 2 מתוך 2,445 רחובות');
	await box.fill('רחוב דיזנגוף');
	await box.press('Enter');
	await expect(page.getByText('כבר מצאתם את דיזנגוף')).toBeVisible();
	await expect(score).toHaveText('4.6 ק״מ, 0.6% מהעיר, 2 מתוך 2,445 רחובות');
	await box.fill('אין רחוב כזה');
	await box.press('Enter');
	await expect(page.getByText('אין רחוב או חוף בשם הזה')).toBeVisible();
	await expect(box).toHaveValue('');
	await expect(box).toBeFocused();
	await expect(score).toHaveText('4.6 ק״מ, 0.6% מהעיר, 2 מתוך 2,445 רחובות');
});

test('an English guess names its street when it is the first thing typed', async ({ page }) => {
	await page.goto('/');
	const box = page.getByLabel('שם רחוב');
	const score = page.getByRole('status');
	await expect(score).toHaveText('0 ק״מ, 0% מהעיר, 0 מתוך 2,445 רחובות');
	await box.fill('Dizengoff');
	await box.press('Enter');
	await expect(score).toHaveText('3 ק״מ, 0.4% מהעיר, 1 מתוך 2,445 רחובות');
	await expect(page.getByText('דיזנגוף · ')).toBeVisible();
});

test('switching language keeps the count, flips the direction and is remembered', async ({
	page
}) => {
	await page.goto('/');
	const html = page.locator('html');
	const count = page.getByRole('status');
	await expect(html).toHaveAttribute('lang', 'he');
	await expect(html).not.toHaveAttribute('dir');
	await expect(page.locator('body')).toHaveAttribute('dir', 'rtl');
	await page.getByLabel('שם רחוב').fill('דיזנגוף');
	await page.getByLabel('שם רחוב').press('Enter');
	await expect(count).toHaveText('3 ק״מ, 0.4% מהעיר, 1 מתוך 2,445 רחובות');
	await page.getByRole('button', { name: 'English' }).click();
	await expect(count).toHaveText('3 km, 0.4% of the city, 1 of 2,445 streets');
	await expect(page.getByText('Meir Dizengoff · ')).toBeVisible();
	await expect(html).toHaveAttribute('lang', 'en');
	await expect(page.locator('body')).toHaveAttribute('dir', 'ltr');
	await page.getByRole('button', { name: 'Got it' }).click();
	await expect(page.getByRole('button', { name: 'Got it' })).toBeHidden();
	await expect(page.getByLabel('Street or beach name')).toBeFocused();
	await page.reload();
	await expect(html).toHaveAttribute('lang', 'en');
	await expect(page.getByLabel('Street or beach name')).toBeVisible();
	await expect(page.getByRole('button', { name: 'Got it' })).toBeHidden();
});

test.describe('an English browser', () => {
	test.use({ locale: 'en-US' });

	test('opens in English, left to right', async ({ page }) => {
		await page.goto('/');
		await expect(page.locator('html')).toHaveAttribute('lang', 'en');
		await expect(page.locator('body')).toHaveAttribute('dir', 'ltr');
		await expect(page.getByRole('heading')).toHaveText('Tel Aviv by heart');
		await expect(page.getByRole('status')).toHaveText('0 km, 0% of the city, 0 of 2,445 streets');
	});
});

test('named streets are still named after a reload', async ({ page }) => {
	await page.goto('/');
	const box = page.getByLabel('שם רחוב');
	const count = page.getByRole('status');
	await expect(count).toHaveText('0 ק״מ, 0% מהעיר, 0 מתוך 2,445 רחובות');
	await box.fill('דיזנגוף');
	await box.press('Enter');
	await expect(count).toHaveText('3 ק״מ, 0.4% מהעיר, 1 מתוך 2,445 רחובות');
	await page.reload();
	await expect(page.locator('canvas')).toBeVisible();
	await expect(count).toHaveText('3 ק״מ, 0.4% מהעיר, 1 מתוך 2,445 רחובות');
	await box.fill('דיזנגוף');
	await box.press('Enter');
	await expect(count).toHaveText('3 ק״מ, 0.4% מהעיר, 1 מתוך 2,445 רחובות');
	await box.fill('אלנבי');
	await box.press('Enter');
	await expect(count).toHaveText('4.8 ק״מ, 0.6% מהעיר, 2 מתוך 2,445 רחובות');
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
	await expect(count).toHaveText('3 ק״מ, 0.4% מהעיר, 1 מתוך 2,445 רחובות');
	await page.reload();
	await expect(page.locator('canvas')).toBeVisible();
	await expect(count).toHaveText('0 ק״מ, 0% מהעיר, 0 מתוך 2,445 רחובות');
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
	await page.getByLabel('שם רחוב').fill('דיזנגוף');
	await page.getByLabel('שם רחוב').press('Enter');
	await expect(page.locator('.map')).toHaveAttribute('aria-busy', 'false', { timeout: 15_000 });
	expect(requests.filter((url) => !url.startsWith('http://localhost:4173/'))).toEqual([]);
	expect(await page.evaluate(() => document.cookie)).toBe('');
	expect(await context.cookies()).toEqual([]);
});

test('without a share sheet, the player can save the picture and copy the text', async ({
	context,
	page
}) => {
	await context.grantPermissions(['clipboard-read', 'clipboard-write']);
	await page.goto('/');
	await page.getByLabel('שם רחוב').fill('דיזנגוף');
	await page.getByLabel('שם רחוב').press('Enter');
	await expect(page.getByRole('status')).toHaveText('3 ק״מ, 0.4% מהעיר, 1 מתוך 2,445 רחובות');
	const shareButton = page.getByRole('button', { name: 'שיתוף' });
	await shareButton.click();
	const dialog = page.getByRole('dialog', { name: 'שיתוף' });
	await expect(dialog.getByRole('button', { name: 'שיתוף' })).toHaveCount(0);
	await expect(shareButton).toHaveAttribute('aria-busy', 'false');
	const text =
		'מצאתי רחוב אחד בתל אביב-יפו, 3 ק״מ (0.4% מהעיר). כמה אתם מכירים? http://localhost:4173';
	await expect(dialog).toContainText(text);
	const download = page.waitForEvent('download');
	await dialog.getByRole('link', { name: 'שמירת התמונה' }).click();
	const saved = await download;
	expect(saved.suggestedFilename()).toBe('tel-aviv.png');
	const bytes = await readFile(await saved.path());
	expect([...bytes.subarray(0, 4)]).toEqual([0x89, 0x50, 0x4e, 0x47]);
	await dialog.getByRole('button', { name: 'העתקת הטקסט' }).click();
	await expect(dialog).toContainText('הטקסט הועתק');
	expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(text);
	await page.keyboard.press('Escape');
	await expect(dialog).toBeHidden();
	await expect(shareButton).toBeFocused();
});

test('where there is a share sheet, the dialog offers it, and a refusal leaves the dialog open', async ({
	page
}) => {
	await page.addInitScript(() => {
		const calls: string[] = [];
		Object.assign(navigator, {
			canShare: () => true,
			share: (shared: ShareData) => {
				calls.push(`${shared.files?.[0]?.type} ${shared.text}`);
				document.documentElement.dataset.shared = calls.join('|');
				return calls.length === 1
					? Promise.reject(new DOMException('activation spent', 'NotAllowedError'))
					: Promise.resolve();
			}
		});
	});
	await page.goto('/');
	await page.getByLabel('שם רחוב').fill('דיזנגוף');
	await page.getByLabel('שם רחוב').press('Enter');
	await expect(page.getByRole('status')).toHaveText('3 ק״מ, 0.4% מהעיר, 1 מתוך 2,445 רחובות');
	await page.getByRole('button', { name: 'שיתוף' }).click();
	const dialog = page.getByRole('dialog', { name: 'שיתוף' });
	await dialog.getByRole('button', { name: 'שיתוף' }).click();
	await expect(page.locator('html')).toHaveAttribute('data-shared', /image/u);
	await expect(dialog).toBeVisible();
	await dialog.getByRole('button', { name: 'שיתוף' }).click();
	await expect(dialog).toBeHidden();
	const sent =
		'image/png מצאתי רחוב אחד בתל אביב-יפו, 3 ק״מ (0.4% מהעיר). כמה אתם מכירים? http://localhost:4173';
	await expect(page.locator('html')).toHaveAttribute('data-shared', `${sent}|${sent}`);
});

test('the map works and names streets when the place files are missing', async ({ page }) => {
	const errors: string[] = [];
	page.on('pageerror', (error) => errors.push(error.message));
	await page.route('**/places.json', (route) => route.fulfill({ status: 404 }));
	await page.route('**/landmarks.json', (route) => route.fulfill({ status: 404 }));
	await page.goto('/');
	await expect(page.locator('.map')).toHaveAttribute('aria-busy', 'false', { timeout: 15_000 });
	await expect(page.locator('.map')).not.toHaveClass(/sea/u);
	const box = page.getByLabel('שם רחוב');
	await box.fill('דיזנגוף');
	await box.press('Enter');
	await expect(page.getByRole('status').first()).toContainText('1 מתוך');
	expect(errors).toEqual([]);
});

const ended = 'המשחק נגמר · בקו מקווקו: הרחובות והחופים שלא מצאתם';
const oneStreet = '3 ק״מ, 0.4% מהעיר, 1 מתוך 2,445 רחובות';
const twoStreets = '4.8 ק״מ, 0.6% מהעיר, 2 מתוך 2,445 רחובות';

const guessStreet = async (page: Page, name: string) => {
	await page.getByLabel('שם רחוב').fill(name);
	await page.getByLabel('שם רחוב').press('Enter');
};

test('showing all streets asks first, then ends the run for good', async ({ page }) => {
	await page.goto('/');
	const score = page.getByRole('status');
	const revealButton = page.getByRole('button', { name: 'הצגת כל הרחובות' });
	const question = page.getByRole('dialog', { name: 'להציג את כל הרחובות?' });
	await expect(page.locator('canvas')).toBeVisible();
	await guessStreet(page, 'דיזנגוף');
	await expect(score).toHaveText(oneStreet);

	await revealButton.click();
	await expect(question).toHaveAccessibleDescription('המשחק ייגמר, והתוצאה תישאר רחוב אחד.');
	await expect(question.getByRole('button', { name: 'ביטול' })).toBeFocused();
	await question.getByRole('button', { name: 'ביטול' }).click();
	await expect(question).toBeHidden();
	await revealButton.click();
	await page.keyboard.press('Escape');
	await expect(question).toBeHidden();
	await expect(page.getByText(ended)).toBeHidden();
	await guessStreet(page, 'אלנבי');
	await expect(score).toHaveText(twoStreets);

	await revealButton.click();
	await question.getByRole('button', { name: 'להציג ולסיים' }).click();
	await expect(page.locator('p.ended')).toBeFocused();
	await expect(revealButton).toBeHidden();
	await guessStreet(page, 'רוטשילד');
	await expect(score).toHaveText(twoStreets);

	await page.reload();
	await expect(page.locator('canvas')).toBeVisible();
	await expect(score).toHaveText(twoStreets);
	await expect(page.getByText(ended)).toBeVisible();
	await expect(revealButton).toBeHidden();
});

test('starting over asks first, then clears the ended run', async ({ page }) => {
	await page.goto('/');
	const score = page.getByRole('status');
	const startOverButton = page.getByRole('button', { name: 'התחלה מחדש' });
	const question = page.getByRole('dialog', { name: 'להתחיל מחדש?' });
	await expect(page.locator('canvas')).toBeVisible();
	await guessStreet(page, 'דיזנגוף');
	await page.getByRole('button', { name: 'הצגת כל הרחובות' }).click();
	await page.getByRole('button', { name: 'להציג ולסיים' }).click();
	await expect(page.getByText(ended)).toBeVisible();

	await startOverButton.click();
	await expect(question).toHaveAccessibleDescription('כל הרחובות והחופים שמצאתם במצב הזה יימחקו.');
	await question.getByRole('button', { name: 'ביטול' }).click();
	await expect(question).toBeHidden();
	await expect(score).toHaveText(oneStreet);
	await expect(page.getByText(ended)).toBeVisible();

	await startOverButton.click();
	await question.getByRole('button', { name: 'למחוק ולהתחיל' }).click();
	await expect(score).toHaveText('0 ק״מ, 0% מהעיר, 0 מתוך 2,445 רחובות');
	await expect(page.getByText(ended)).toBeHidden();
	await expect(page.getByRole('button', { name: 'הצגת כל הרחובות' })).toBeVisible();
	await guessStreet(page, 'אלנבי');
	await expect(score).toHaveText('1.7 ק״מ, 0.2% מהעיר, 1 מתוך 2,445 רחובות');
	await page.reload();
	await expect(score).toHaveText('1.7 ק״מ, 0.2% מהעיר, 1 מתוך 2,445 רחובות');
	await expect(page.getByText(ended)).toBeHidden();
});

test('a zero in Hebrew text is a full-height digit, not the font’s small Hebrew zero', async ({
	page
}) => {
	await page.goto('/');
	const features = await page
		.locator('output')
		.evaluate((element) => getComputedStyle(element).fontFeatureSettings);
	expect(features).toContain('"locl" 0');
});
