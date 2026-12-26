import { readFileSync } from 'node:fs';
import { expect, type Page, type Response, test } from '@playwright/test';
import type { NeighbourhoodFile } from '../src/lib/sets';
import type { StreetFile } from '../src/lib/streets';
import { lookAt, settled as settledCamera, stampsOn } from './map';
import { guessStreet, mapMatches, matchesPicture, settled } from './play';

const { streets }: StreetFile = JSON.parse(readFileSync('static/streets.json', 'utf8'));
const places: NeighbourhoodFile = JSON.parse(readFileSync('static/neighbourhoods.json', 'utf8'));

const maozAviv = [801, 804, 806, 817, 2051];
const ayalon = 2226;
const small = [12, 16, 20];

const streetsOf = (codes: number[]) =>
	streets
		.filter((_, index) => places.streets[index]?.some((code) => codes.includes(code)))
		.map((street) => street.code);

const withNeighbourhoods = async (page: Page, load: () => Promise<Response | null>) => {
	const loaded = page.waitForResponse('**/neighbourhoods.json');
	await load();
	await loaded;
	await settled(page);
};

const openWith = async (page: Page, named: number[], hard = false) => {
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await page.addInitScript(
		([progress, mode]) => {
			localStorage.setItem('note', 'dismissed');
			if (localStorage.getItem('mode')) return;
			localStorage.setItem('mode', mode);
			localStorage.setItem(
				mode === 'hard' ? 'geo-games:hard-progress' : 'geo-games:progress',
				progress
			);
		},
		[JSON.stringify({ named, beaches: [], ended: false }), hard ? 'hard' : 'normal'] as const
	);
	await withNeighbourhoods(page, () => page.goto('/'));
};

const listButton = (page: Page) => page.getByRole('button', { name: 'שכונות וחופים' });

test('no list before anything is reached, and progress below half stays hidden', async ({
	page
}) => {
	await openWith(page, maozAviv.slice(0, 2));
	await expect(listButton(page)).toBeHidden();
	expect(await stampsOn(page)).toEqual([]);
	await guessStreet(page, 'חוף גורדון');
	await listButton(page).click();
	await expect(page.getByRole('dialog').getByRole('listitem')).toHaveText([/חופים\s*1 מתוך 13/u]);
});

test('the list opens and closes from the keyboard and gives the focus back', async ({ page }) => {
	await openWith(page, streetsOf(small));
	await expect(listButton(page)).toBeVisible();
	await listButton(page).focus();
	await page.keyboard.press('Enter');
	const list = page.getByRole('dialog', { name: 'שכונות וחופים' });
	await expect(list.getByRole('button', { name: 'סגירה' })).toBeFocused();
	await expect(list.getByRole('listitem').first()).toContainText('חופים');
	await expect(list.getByRole('listitem').filter({ hasText: 'מעוז אביב' })).toContainText(
		'5 מתוך 5'
	);
	await page.keyboard.press('Escape');
	await expect(list).toBeHidden();
	await expect(listButton(page)).toBeFocused();
});

test('the list of neighbourhoods and beaches', async ({ page }) => {
	await openWith(page, [...streetsOf(small), ...streetsOf([3]).slice(0, 5)]);
	await listButton(page).click();
	await expect(page.getByRole('dialog').getByRole('listitem').nth(4)).toBeVisible();
	await matchesPicture(page, 'neighbourhood-list.png');
});

test('a neighbourhood half named, in pencil on the map', async ({ page }) => {
	await openWith(page, maozAviv.slice(0, 3));
	await lookAt(page, [34.803, 32.102, 34.825, 32.121]);
	await settledCamera(page);
	await expect.poll(() => stampsOn(page)).toContainEqual({ name: 'מעוז אביב', complete: false });
	await mapMatches(page, 'neighbourhood-half.png');
});

test('the moment a neighbourhood is complete', async ({ page }) => {
	await openWith(page, maozAviv.slice(0, 4).with(3, 2051));
	await expect(listButton(page)).toBeVisible();
	await guessStreet(page, 'קדש ברנע');
	await settledCamera(page);
	await expect(page.locator('.plaque')).toContainText('כל 5 הרחובות נמצאו');
	await expect.poll(() => stampsOn(page)).toContainEqual({ name: 'מעוז אביב', complete: true });
	await matchesPicture(page, 'neighbourhood-complete.png');
	await withNeighbourhoods(page, () => page.reload());
	await expect.poll(async () => (await stampsOn(page)).length).toBeGreaterThan(0);
	await expect(page.locator('.plaque')).toBeHidden();
});

for (const hard of [false, true])
	test(`Ayalon completes 17 neighbourhoods at once and stays readable${hard ? ', in hard mode' : ''}`, async ({
		page
	}) => {
		await openWith(
			page,
			streets.map((street) => street.code).filter((code) => code !== ayalon),
			hard
		);
		await expect(listButton(page)).toBeVisible();
		await guessStreet(page, 'נתיבי איילון');
		const plaque = page.locator('.plaque');
		await expect(plaque).toContainText('17 שכונות הושלמו');
		await expect(plaque).toContainText('ועוד 14');
		await expect(plaque).toBeInViewport({ ratio: 1 });
		await expect(plaque.locator('bdi')).toHaveCount(3);
		await expect.poll(async () => (await stampsOn(page)).length).toBeGreaterThan(3);
		const names = (await stampsOn(page)).map(({ name }) => name);
		expect(new Set(names).size).toBe(names.length);
	});

test.describe('an English browser', () => {
	test.use({ locale: 'en-US' });

	test('the list and the stamps are in English and change with the language', async ({ page }) => {
		await openWith(page, maozAviv);
		await page.getByRole('button', { name: 'Neighbourhoods and beaches' }).click();
		const list = page.getByRole('dialog');
		await expect(list.getByRole('listitem').filter({ hasText: 'Maoz Aviv' })).toContainText(
			'5 of 5'
		);
		await list.getByRole('button', { name: 'Close' }).click();
		await lookAt(page, [34.803, 32.102, 34.825, 32.121]);
		await expect.poll(() => stampsOn(page)).toContainEqual({ name: 'Maoz Aviv', complete: true });
		await page.getByRole('button', { name: 'עברית' }).click();
		await expect.poll(() => stampsOn(page)).toContainEqual({ name: 'מעוז אביב', complete: true });
	});
});
