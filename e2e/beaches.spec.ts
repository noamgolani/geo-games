import { expect, type Page, test } from '@playwright/test';
import type { Map } from 'maplibre-gl';
import {
	beachLabels,
	camera,
	expectInside,
	lookAt,
	redrawn,
	settled as settledCamera
} from './map';
import { guessStreet, mapMatches, matchesPicture, openKeyboard, settled } from './play';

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

const inkedShore = (page: Page) =>
	page.locator('.map').evaluate((element) => {
		const { map } = element as HTMLElement & { map: Map };
		const codes = Array.from({ length: 27 }, (_, index) => index + 1);
		return codes.filter((id) => map.getFeatureState({ source: 'beach', id })['named'] === true);
	});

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
	await expect(line).toHaveText('חוף פרישמן · קו החוף 1/27');
	await expect(page.getByRole('status')).toHaveText(nothing);
	await guessStreet(page, 'חוף פרישמן');
	await expect(line).toHaveText('כבר מצאתם את חוף פרישמן');
	await page.reload();
	await settled(page);
	await guessStreet(page, 'הצוק');
	await expect(line).toHaveText('חוף הצוק הצפוני ועוד 1 · קו החוף 3/27');
	const inked = await inkedShore(page);
	expect(inked).toHaveLength(3);
	expect(await savedBeaches(page)).toEqual(expect.arrayContaining(inked));
	await page.getByRole('button', { name: 'התחלה מחדש' }).click();
	await page.getByRole('button', { name: 'למחוק ולהתחיל' }).click();
	expect(await savedBeaches(page)).toEqual([]);
	expect(await inkedShore(page)).toEqual([]);
});

test('a bare name shared by a street and a port names both, and the line says which is the shore', async ({
	page
}) => {
	await open(page);
	const line = page.locator('form p');
	await guessStreet(page, 'נמל יפו');
	await expect(line).toHaveText('נמל יפו · 0.5 ק״מ · וגם נמל יפו על קו החוף');
	await guessStreet(page, 'המרינה');
	await expect(line).toHaveText('המרינה · קו החוף 2/27');
	await expect(page.getByRole('status')).toContainText(' 1 מתוך 2,445 ');
});

test('in hard mode a beach is named while its street does not touch yet', async ({ page }) => {
	await open(page);
	await page.getByRole('checkbox', { name: 'מצב קשה' }).check();
	await guessStreet(page, 'אלנבי');
	await guessStreet(page, 'פרישמן');
	await expect(page.locator('form p')).toHaveText('חוף פרישמן · הרחוב עוד לא נוגע');
	await expect(page.getByRole('status')).toContainText(' 1 מתוך 2,445 ');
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
	expectInside([34.7658, 32.078_92, 34.779_97, 32.081_48], both.view);
});

test('the longest line, two streets and a beach, at 360 pixels', async ({ page }) => {
	await page.setViewportSize({ width: 360, height: 740 });
	await page.addInitScript(() => localStorage.setItem('note', 'dismissed'));
	await open(page);
	await guessStreet(page, 'גורדון');
	await expect(page.locator('form p')).toHaveText(
		'גורדון יהודה ליב ועוד 1 · 1.2 ק״מ · וגם חוף גורדון'
	);
	const { zoom, view } = await settledCamera(page);
	expect(zoom).toBeGreaterThan(13);
	expect(view[2]).toBeLessThan(34.82);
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
		await expect(line).toHaveText('Hilton beach and 1 more · shore 3 of 27');
	});

	test('the longest line while typing at 360 pixels', async ({ page }) => {
		await page.setViewportSize({ width: 360, height: 640 });
		await page.addInitScript(() => localStorage.setItem('note', 'dismissed'));
		await open(page);
		await openKeyboard(page, 350);
		await guessStreet(page, 'נמל תל אביב');
		const line = page.locator('form p');
		await expect(line).toHaveText('Namel Tel Aviv · 0.5 km · and Tel Aviv Port on the shore');
		await expect(page.locator('.share bdi')).toBeInViewport({ ratio: 1 });
		await settledCamera(page);
		await matchesPicture(page, 'keyboard-longest-line-english.png');
	});
});

test.describe('the look of the beaches', () => {
	test.use({ deviceScaleFactor: 3 });

	test.beforeEach(async ({ page }) => {
		await page.addInitScript(() => localStorage.setItem('note', 'dismissed'));
		await open(page);
	});

	test('the whole coast with its 27 places still to be named', async ({ page }) => {
		await lookAt(page, [34.742, 32.034, 34.795, 32.148]);
		await settledCamera(page);
		await mapMatches(page, 'beaches-unnamed.png', 'device');
	});

	test('Gordon beach named beside two that are not', async ({ page }) => {
		await guessStreet(page, 'חוף גורדון');
		await lookAt(page, [34.759, 32.0765, 34.771, 32.0845]);
		await settledCamera(page);
		await expect.poll(() => beachLabels(page)).toContain('גורדון');
		await redrawn(page);
		await mapMatches(page, 'beach-named.png', 'device');
	});

	test('Tel Aviv Port named, with the same ink edge as a named beach, beside the Yarkon mouth that is not', async ({
		page
	}) => {
		await guessStreet(page, 'חוף נמל תל אביב');
		await lookAt(page, [34.768, 32.0935, 34.78, 32.1045]);
		await settledCamera(page);
		await expect.poll(() => beachLabels(page)).toContain('נמל תל אביב');
		await redrawn(page);
		await mapMatches(page, 'port-named.png', 'device');
	});

	test('a beach and a port named on the whole coast, the port thinner', async ({ page }) => {
		await guessStreet(page, 'חוף גורדון');
		await guessStreet(page, 'חוף נמל תל אביב');
		await lookAt(page, [34.742, 32.034, 34.795, 32.148]);
		await settledCamera(page);
		await redrawn(page);
		await mapMatches(page, 'shore-named-whole-coast.png', 'device');
	});

	test('the joint between Aviv and Geula beaches, close up', async ({ page }) => {
		await lookAt(page, [34.7605, 32.068, 34.7665, 32.073]);
		await settledCamera(page);
		await mapMatches(page, 'beach-joint.png', 'device');
	});
});
