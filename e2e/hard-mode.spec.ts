import { expect, type Page, test } from '@playwright/test';
import { guessStreet, matchesPicture, settled, shareMatchesPicture } from './play';

const sample = 'src/lib/sample-streets.json';
const city = 'static/streets.json';
const oneStreet = '3 ק״מ, 0.4% מהעיר, 1 מתוך 2,445 רחובות';
const twoStreets = '4.8 ק״מ, 0.6% מהעיר, 2 מתוך 2,445 רחובות';

test('hard mode names only touching streets, is kept after a reload and can change after starting over', async ({
	page
}) => {
	await page.goto('/');
	const score = page.getByRole('status');
	const mode = page.getByRole('checkbox', { name: 'מצב קשה' });
	const startOverButton = page.getByRole('button', { name: 'התחלה מחדש' });
	await expect(mode).toBeEnabled();
	await expect(startOverButton).toBeHidden();
	await mode.focus();
	await page.keyboard.press('Space');
	await expect(mode).toBeChecked();
	await page.reload();
	await expect(mode).toBeEnabled();
	await expect(mode).toBeChecked();

	await guessStreet(page, 'דיזנגוף');
	await expect(score).toHaveText(oneStreet);
	await expect(mode).toBeHidden();
	await guessStreet(page, 'אלנבי');
	await expect(page.getByText('השם נכון, אבל הרחוב עוד לא נוגע ברחובות שלכם')).toBeVisible();
	await expect(score).toHaveText(oneStreet);
	await page.reload();
	await expect(score).toHaveText(oneStreet);
	await expect(page.getByLabel('שם רחוב')).toHaveAccessibleDescription(
		'הקלידו רחוב שנוגע ברחובות שלכם'
	);
	await guessStreet(page, 'אלנבי');
	await expect(score).toHaveText(oneStreet);
	await guessStreet(page, 'פרישמן');
	await expect(score).toContainText(' 2 מתוך ');

	await startOverButton.click();
	await page.getByRole('button', { name: 'למחוק ולהתחיל' }).click();
	await expect(mode).toBeFocused();
	await expect(mode).toBeChecked();
	await mode.uncheck();
	await guessStreet(page, 'דיזנגוף');
	await guessStreet(page, 'אלנבי');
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

for (const { locale, mode, share, suffix, start, apart, score } of [
	{
		locale: 'he-IL',
		mode: 'מצב קשה',
		share: 'שיתוף',
		suffix: '',
		start: 'הרחוב הראשון חופשי, ואחריו רק רחובות נוגעים',
		apart: 'השם נכון, אבל הרחוב עוד לא נוגע ברחובות שלכם',
		score: ' 1 מתוך '
	},
	{
		locale: 'en-US',
		mode: 'Hard mode',
		share: 'Share',
		suffix: '-english',
		start: 'Start anywhere, then only touching streets',
		apart: 'Right name, but it does not touch your streets yet',
		score: ' 1 of '
	}
])
	test.describe(`hard mode in ${locale}`, () => {
		test.use({ locale });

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
