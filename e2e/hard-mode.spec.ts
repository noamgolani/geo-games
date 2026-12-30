import { readFileSync } from 'node:fs';
import { expect, type Page, test } from '@playwright/test';
import { unpack } from '../src/lib/streets';
import { guessStreet, matchesPicture, openKeyboard, settled, shareMatchesPicture } from './play';

const sample = 'src/lib/sample-streets.json';
const city = 'static/streets.json';
const oneStreet = '3 ק״מ, 0.4% מהעיר, 1 מתוך 2,445 רחובות';
const twoStreets = '4.8 ק״מ, 0.6% מהעיר, 2 מתוך 2,445 רחובות';
const noStreets = '0 ק״מ, 0% מהעיר, 0 מתוך 2,445 רחובות';

const saved = (page: Page) =>
	page.evaluate(() => ({
		normal: localStorage.getItem('geo-games:progress'),
		hard: localStorage.getItem('geo-games:hard-progress')
	}));

test('hard mode names only touching streets and is kept after a reload', async ({ page }) => {
	await page.goto('/');
	const score = page.getByRole('status');
	const mode = page.getByRole('checkbox', { name: 'מצב קשה' });
	await expect(mode).toBeEnabled();
	await mode.focus();
	await page.keyboard.press('Space');
	await expect(mode).toBeChecked();
	await page.reload();
	await expect(mode).toBeEnabled();
	await expect(mode).toBeChecked();

	await guessStreet(page, 'דיזנגוף');
	await expect(score).toHaveText(oneStreet);
	await guessStreet(page, 'אלנבי');
	await expect(page.getByText('השם נכון, אבל הרחוב עוד לא נוגע ברחובות שלכם')).toBeVisible();
	await expect(score).toHaveText(oneStreet);
	await page.reload();
	await expect(score).toHaveText(oneStreet);
	await expect(page.getByLabel('שם רחוב')).toHaveAccessibleDescription('הקלידו רחוב נוגע או חוף');
	await guessStreet(page, 'פרישמן');
	await expect(score).toContainText(' 2 מתוך ');
});

test('each mode keeps its own run, and starting over clears only the one on screen', async ({
	page
}) => {
	await page.goto('/');
	const { streets } = unpack(JSON.parse(readFileSync(city, 'utf8')));
	const code = (name: string) => streets.find((street) => street.he === name)?.code;
	const normal = JSON.stringify({ named: [code('דיזנגוף'), code('אלנבי')] });
	await page.evaluate((run) => localStorage.setItem('geo-games:progress', run), normal);
	await page.reload();
	const score = page.getByRole('status');
	const mode = page.getByRole('checkbox', { name: 'מצב קשה' });
	await expect(score).toHaveText(twoStreets);
	await expect(mode).not.toBeChecked();

	await mode.check();
	await expect(score).toHaveText(noStreets);
	await guessStreet(page, 'דיזנגוף');
	await expect(score).toHaveText(oneStreet);
	expect((await saved(page)).normal).toBe(normal);

	await mode.uncheck();
	await expect(score).toHaveText(twoStreets);
	await mode.check();
	await expect(score).toHaveText(oneStreet);

	await page.getByRole('button', { name: 'התחלה מחדש' }).click();
	await page.getByRole('button', { name: 'למחוק ולהתחיל' }).click();
	await expect(score).toHaveText(noStreets);
	await expect(mode).toBeChecked();
	expect(await saved(page)).toEqual({ normal, hard: '{"named":[],"beaches":[]}' });
	await mode.uncheck();
	await expect(score).toHaveText(twoStreets);
});

const open = async (page: Page, streets: string, mode: string) => {
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await page.route('**/streets.json', (route) => route.fulfill({ path: streets }));
	await page.addInitScript(() => localStorage.setItem('note', 'dismissed'));
	await page.goto('/');
	await settled(page);
	await page.getByRole('checkbox', { name: mode }).check();
};

for (const { locale, mode, share, suffix, start, apart, score, none } of [
	{
		locale: 'he-IL',
		mode: 'מצב קשה',
		share: 'שיתוף',
		suffix: '',
		start: 'הרחוב הראשון חופשי, ואחריו רק רחובות נוגעים',
		apart: 'השם נכון, אבל הרחוב עוד לא נוגע ברחובות שלכם',
		score: ' 1 מתוך ',
		none: ' 0 מתוך '
	},
	{
		locale: 'en-US',
		mode: 'Hard mode',
		share: 'Share',
		suffix: '-english',
		start: 'Start anywhere, then only touching streets',
		apart: 'Right name, but it does not touch your streets yet',
		score: ' 1 of ',
		none: ' 0 of '
	}
])
	test.describe(`hard mode in ${locale}`, () => {
		test.use({ locale });

		test('the title and the footer each stay on one line at 360 pixels', async ({ page }) => {
			await page.setViewportSize({ width: 360, height: 740 });
			await open(page, sample, mode);
			await guessStreet(page, 'דיזנגוף');
			await matchesPicture(page, `hard-mode-narrow${suffix}.png`);
		});

		test('back in the normal run after naming a street in hard mode', async ({ page }) => {
			await open(page, sample, mode);
			await guessStreet(page, 'דיזנגוף');
			await page.getByRole('checkbox', { name: mode }).uncheck();
			await expect(page.getByRole('status')).toContainText(none);
			await matchesPicture(page, `hard-mode-switched-back${suffix}.png`);
		});

		test('hard mode chosen', async ({ page }) => {
			await open(page, sample, mode);
			await expect(page.getByText(start)).toBeVisible();
			await matchesPicture(page, `hard-mode-chosen${suffix}.png`);
		});

		test('the share fallback of a hard-mode run', async ({ page }) => {
			await open(page, sample, mode);
			await guessStreet(page, 'דיזנגוף');
			await shareMatchesPicture(page, share, `share-fallback-hard-mode${suffix}.png`);
		});

		test('a right name that does not touch', async ({ page }) => {
			await open(page, city, mode);
			await guessStreet(page, 'דיזנגוף');
			await guessStreet(page, 'אלנבי');
			await expect(page.getByText(apart)).toBeVisible();
			await expect(page.getByRole('textbox')).toHaveValue('');
			await expect(page.getByRole('status')).toContainText(score);
			await matchesPicture(page, `hard-mode-not-touching${suffix}.png`);
		});
	});

for (const { locale, mode, apart, suffix, room } of [
	{
		locale: 'he-IL',
		mode: 'מצב קשה',
		apart: 'השם נכון, אבל הרחוב עוד לא נוגע ברחובות שלכם',
		suffix: '',
		room: true
	},
	{
		locale: 'en-US',
		mode: 'Hard mode',
		apart: 'Right name, but it does not touch your streets yet',
		suffix: '-english',
		room: false
	}
])
	test.describe(`hard mode above an open keyboard in ${locale}`, () => {
		test.use({ locale, viewport: { width: 360, height: 640 } });

		test('the longest answer is whole, and the share of the city is whole or gone', async ({
			page
		}) => {
			await open(page, city, mode);
			await openKeyboard(page, 350);
			await guessStreet(page, 'דיזנגוף');
			await expect(page.locator('.share')).toBeInViewport({ ratio: 1 });
			await guessStreet(page, 'אלנבי');
			await expect(page.getByText(apart)).toBeInViewport({ ratio: 1 });
			const figure = page.locator('.share bdi');
			if (room) await expect(figure).toBeInViewport({ ratio: 1 });
			else await expect(figure).not.toBeInViewport();
			await matchesPicture(page, `hard-mode-keyboard${suffix}.png`);
		});
	});
