import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { unpack } from '../src/lib/streets';

test('naming streets raises the score and a wrong guess stays in the box', async ({ page }) => {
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
	await expect(page.getByText('אין רחוב, חוף או נמל בשם הזה')).toBeVisible();
	await expect(box).toHaveValue('אין רחוב כזה');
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
	await page.reload();
	await expect(html).toHaveAttribute('lang', 'en');
	await expect(page.getByLabel('Street, beach or port')).toBeVisible();
});

test('the how to play note closes with its button and stays closed after a reload', async ({
	page
}) => {
	await page.goto('/');
	const note = page.locator('.note');
	await page.getByRole('button', { name: 'הבנתי' }).click();
	await expect(note).toBeHidden();
	await expect(page.getByLabel('שם רחוב')).toBeFocused();
	await page.reload();
	await expect(page.getByRole('status')).toContainText(' 0 מתוך ');
	await expect(note).toBeHidden();
});

test('the how to play note stays after a wrong guess, closes on the first right one and stays closed after a reload', async ({
	page
}) => {
	await page.goto('/');
	const note = page.locator('.note');
	await guessStreet(page, 'אין רחוב כזה');
	await expect(page.getByText('אין רחוב, חוף או נמל בשם הזה')).toBeVisible();
	await expect(note).toBeVisible();
	await expect(page.getByLabel('שם רחוב')).toHaveValue('אין רחוב כזה');
	await guessStreet(page, 'דיזנגוף');
	await expect(page.getByRole('status')).toContainText(' 1 מתוך ');
	await expect(note).toBeHidden();
	await page.reload();
	await expect(page.getByRole('status')).toContainText(' 1 מתוך ');
	await expect(note).toBeHidden();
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

for (const how of ['are missing', 'never answer'])
	test(`the map works and names streets when the place files ${how}`, async ({ page }) => {
		const errors: string[] = [];
		page.on('pageerror', (error) => errors.push(error.message));
		await page.route(/\/(?:places|landmarks)\.[^/]*\.json$/u, (route) =>
			how === 'are missing' ? route.fulfill({ status: 404 }) : null
		);
		await page.goto('/', { waitUntil: 'commit' });
		await expect(page.locator('.map')).toHaveAttribute('aria-busy', 'false', { timeout: 15_000 });
		await expect(page.locator('.map')).not.toHaveClass(/sea/u);
		await guessStreet(page, 'דיזנגוף');
		await expect(page.getByRole('status').first()).toContainText('1 מתוך');
		expect(errors).toEqual([]);
	});

const oneStreet = '3 ק״מ, 0.4% מהעיר, 1 מתוך 2,445 רחובות';
const twoStreets = '4.8 ק״מ, 0.6% מהעיר, 2 מתוך 2,445 רחובות';

const guessStreet = async (page: Page, name: string) => {
	await page.getByLabel('שם רחוב').fill(name);
	await page.getByLabel('שם רחוב').press('Enter');
};

test('a game saved as over opens as an ordinary game and plays on', async ({ page }) => {
	const { streets } = unpack(JSON.parse(await readFile('static/streets.json', 'utf8')));
	const named = streets.filter(({ he }) => he === 'דיזנגוף').map(({ code }) => code);
	await page.addInitScript(
		(saved) => localStorage.setItem('geo-games:progress', saved),
		JSON.stringify({ named, beaches: [], ended: true })
	);
	await page.goto('/');
	const score = page.getByRole('status');
	await expect(score).toHaveText(oneStreet);
	await expect(page.locator('footer .actions').getByRole('button')).toHaveText([
		'התחלה מחדש',
		'לוח חברים',
		'שיתוף'
	]);
	await guessStreet(page, 'אלנבי');
	await expect(score).toHaveText(twoStreets);
});

test('starting over asks first, then clears the run', async ({ page }) => {
	await page.goto('/');
	const score = page.getByRole('status');
	const startOverButton = page.getByRole('button', { name: 'התחלה מחדש' });
	const question = page.getByRole('dialog', { name: 'להתחיל מחדש?' });
	await expect(page.locator('canvas')).toBeVisible();
	await guessStreet(page, 'דיזנגוף');

	await startOverButton.click();
	await expect(question).toHaveAccessibleDescription('כל מה שמצאתם במצב הזה יימחק.');
	await expect(question.getByRole('button', { name: 'ביטול' })).toBeFocused();
	await question.getByRole('button', { name: 'ביטול' }).click();
	await expect(question).toBeHidden();
	await startOverButton.click();
	await page.keyboard.press('Escape');
	await expect(question).toBeHidden();
	await expect(score).toHaveText(oneStreet);

	await startOverButton.click();
	await question.getByRole('button', { name: 'למחוק ולהתחיל' }).click();
	await expect(score).toHaveText('0 ק״מ, 0% מהעיר, 0 מתוך 2,445 רחובות');
	await guessStreet(page, 'אלנבי');
	await expect(score).toHaveText('1.7 ק״מ, 0.2% מהעיר, 1 מתוך 2,445 רחובות');
	await page.reload();
	await expect(score).toHaveText('1.7 ק״מ, 0.2% מהעיר, 1 מתוך 2,445 רחובות');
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
