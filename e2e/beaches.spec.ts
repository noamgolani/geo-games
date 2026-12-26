import { expect, type Page, test } from '@playwright/test';
import {
	beachLabels,
	camera,
	expectInside,
	lookAt,
	redrawn,
	settled as settledCamera
} from './map';
import { guessStreet, mapMatches, matchesPicture, reveal, settled } from './play';

const nothing = '0 ק״מ, 0% מהעיר, 0 מתוך 2,445 רחובות';

const open = async (page: Page) => {
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await page.goto('/');
	await settled(page);
};

const savedBeaches = (page: Page) =>
	page.evaluate(
		() => JSON.parse(localStorage.getItem('geo-games:progress') ?? '{"beaches":[]}').beaches
	);

test('a bare name shared by a street and a beach names both, in one line', async ({ page }) => {
	await open(page);
	const line = page.locator('form p');
	await guessStreet(page, 'פרישמן');
	await expect(line).toHaveText('פרישמן · 1.1 ק״מ · וגם חוף פרישמן');
	await expect(page.getByRole('status')).toContainText(' 1 מתוך 2,445 ');
	await guessStreet(page, 'פרישמן');
	await expect(line).toHaveText('כבר מצאתם את פרישמן');
	await expect(page.getByRole('textbox')).toBeFocused();
});

test('a beach on its own leaves the score alone and is kept after a reload', async ({ page }) => {
	await open(page);
	const line = page.locator('form p');
	await guessStreet(page, 'חוף פרישמן');
	await expect(line).toHaveText('חוף פרישמן · חופים 1/13');
	await expect(page.getByRole('status')).toHaveText(nothing);
	await guessStreet(page, 'חוף פרישמן');
	await expect(line).toHaveText('כבר מצאתם את חוף פרישמן');
	await page.reload();
	await settled(page);
	await guessStreet(page, 'הצוק');
	await expect(line).toHaveText('חוף הצוק הצפוני ועוד 1 · חופים 3/13');
	await page.getByRole('button', { name: 'התחלה מחדש' }).click();
	await page.getByRole('button', { name: 'למחוק ולהתחיל' }).click();
	expect(await savedBeaches(page)).toEqual([]);
});

test('in hard mode a beach is named while its street does not touch yet', async ({ page }) => {
	await open(page);
	await page.getByRole('checkbox', { name: 'מצב קשה' }).check();
	await guessStreet(page, 'אלנבי');
	await guessStreet(page, 'פרישמן');
	await expect(page.locator('form p')).toHaveText('חוף פרישמן · הרחוב עוד לא נוגע');
	await expect(page.getByRole('status')).toContainText(' 1 מתוך 2,445 ');
});

test('after showing all streets no beach can be named', async ({ page }) => {
	await open(page);
	await guessStreet(page, 'חוף הילטון');
	const before = await savedBeaches(page);
	expect(before).toHaveLength(1);
	await reveal(page);
	await guessStreet(page, 'חוף פרישמן');
	await expect(page.locator('form p')).toHaveText('המשחק נגמר. אפשר להתחיל מחדש');
	expect(await savedBeaches(page)).toEqual(before);
});

test('naming a beach moves the map to it, and a street with it brings both into view', async ({
	page
}) => {
	await open(page);
	const before = await camera(page);
	await guessStreet(page, 'חוף תל ברוך');
	const beach = await settledCamera(page);
	expect(beach.zoom).toBeGreaterThan(before.zoom + 1);
	expect(beach.view[1]).toBeGreaterThan(32.1);
	await guessStreet(page, 'פרישמן');
	const both = await settledCamera(page);
	expect(both.zoom).toBeGreaterThan(before.zoom + 1);
	expectInside([34.765_84, 32.079_06, 34.779_97, 32.081_18], both.view);
});

test('the longest line, two streets and a beach, at 360 pixels', async ({ page }) => {
	await page.setViewportSize({ width: 360, height: 740 });
	await page.addInitScript(() => localStorage.setItem('note', 'dismissed'));
	await open(page);
	await guessStreet(page, 'גורדון');
	await expect(page.locator('form p')).toHaveText(
		'גורדון יהודה ליב ועוד 1 · 1.2 ק״מ · וגם חוף גורדון'
	);
	await settledCamera(page);
	await matchesPicture(page, 'beach-longest-line.png');
});

test.describe('an English browser', () => {
	test.use({ locale: 'en-US' });

	test('the same guesses read in English', async ({ page }) => {
		await open(page);
		const line = page.locator('form p');
		await guessStreet(page, 'Frishman');
		await expect(line).toHaveText('Frishman · 1.1 km · and Frishman beach');
		await guessStreet(page, 'Hilton beach');
		await expect(line).toHaveText('Hilton beach · beaches 2 of 13');
	});
});

test.describe('the look of the beaches', () => {
	test.use({ deviceScaleFactor: 3 });

	test.beforeEach(async ({ page }) => {
		await page.emulateMedia({ reducedMotion: 'reduce' });
		await page.addInitScript(() => localStorage.setItem('note', 'dismissed'));
		await page.goto('/');
		await settled(page);
	});

	test('the whole coast with its 13 beaches still to be named', async ({ page }) => {
		await lookAt(page, [34.742, 32.034, 34.795, 32.148]);
		await settledCamera(page);
		await mapMatches(page, 'beaches-unnamed.png', 'device');
	});

	test('Gordon beach named beside two that are not, then the reveal', async ({ page }) => {
		const beside: [number, number, number, number] = [34.759, 32.0765, 34.771, 32.0845];
		await guessStreet(page, 'חוף גורדון');
		await lookAt(page, beside);
		await settledCamera(page);
		await expect.poll(() => beachLabels(page)).toContain('גורדון');
		await redrawn(page);
		await mapMatches(page, 'beach-named.png', 'device');
		await reveal(page);
		await lookAt(page, beside);
		await settledCamera(page);
		await expect.poll(() => beachLabels(page)).toContain('פרישמן');
		await mapMatches(page, 'beaches-revealed.png', 'device');
	});
});
