import { readFileSync } from 'node:fs';
import { expect, type Page, type Response, test } from '@playwright/test';
import { bounds } from '../src/lib/limits';
import type { NeighbourhoodFile } from '../src/lib/sets';
import { unpack } from '../src/lib/streets';
import {
	areasReady,
	awake,
	beachLabels,
	lookAt,
	redrawn,
	settled as settledCamera,
	stampsOn,
	topOnMap
} from './map';
import {
	guessStreet,
	mapMatches,
	matchesPicture,
	openKeyboard,
	settled,
	shareMatchesPicture
} from './play';

const { streets } = unpack(JSON.parse(readFileSync('static/streets.json', 'utf8')));
const places: NeighbourhoodFile = JSON.parse(readFileSync('static/neighbourhoods.json', 'utf8'));

const maozAviv = [801, 804, 806, 817, 2051];
const ayalon = 2226;
const maozAvivArea = 16;
const small = [12, 16, 20];
const many = [
	3, 8, 9, 10, 11, 12, 13, 16, 19, 20, 22, 23, 27, 28, 29, 30, 32, 36, 37, 38, 39, 41, 42
];
type Box = Parameters<typeof lookAt>[1];
const neveTzedek: Box = [34.752, 32.053, 34.776, 32.072];
const oldNorthShore: Box = [34.76, 32.083, 34.782, 32.099];
const bavli: Box = [34.788, 32.088, 34.812, 32.106];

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
		[JSON.stringify({ named, beaches: [] }), hard ? 'hard' : 'normal'] as const
	);
	await withNeighbourhoods(page, () => page.goto('/'));
};

const listButton = (page: Page) => page.getByRole('button', { name: 'שכונות וקו החוף' });

test('no list before anything is reached, and progress below half stays hidden', async ({
	page
}) => {
	await openWith(page, maozAviv.slice(0, 2));
	await expect(listButton(page)).toBeHidden();
	await areasReady(page);
	expect(await stampsOn(page)).toEqual([]);
	await guessStreet(page, 'חוף גורדון');
	await listButton(page).click();
	await expect(page.getByRole('dialog').getByRole('listitem')).toHaveText([
		/קו החוף\s*1 מתוך 27 מקומות/u
	]);
});

test('the list opens and closes from the keyboard and gives the focus back', async ({ page }) => {
	await openWith(page, streetsOf(small));
	await expect(listButton(page)).toBeVisible();
	await listButton(page).focus();
	await page.keyboard.press('Enter');
	const list = page.getByRole('dialog', { name: 'שכונות וקו החוף' });
	await expect(list.getByRole('button', { name: 'סגירה' })).toBeFocused();
	await expect(list.getByRole('listitem').first()).toContainText('קו החוף');
	await expect(list.getByRole('listitem').filter({ hasText: 'מעוז אביב' })).toContainText(
		'5 מתוך 5'
	);
	await page.keyboard.press('Escape');
	await expect(list).toBeHidden();
	await expect(listButton(page)).toBeFocused();
});

test('the list of neighbourhoods and the shore', async ({ page }) => {
	await openWith(page, [...streetsOf(small), ...streetsOf([3]).slice(0, 5)]);
	await listButton(page).click();
	await expect(page.getByRole('dialog').getByRole('listitem').nth(4)).toBeVisible();
	await matchesPicture(page, 'neighbourhood-list.png');
});

test('a neighbourhood half named stays muted and has no name on the map', async ({ page }) => {
	await openWith(page, maozAviv.slice(0, 3));
	await expect(listButton(page)).toBeVisible();
	await areasReady(page);
	await redrawn(page);
	expect(await stampsOn(page)).toEqual([]);
	expect(await awake(page, [maozAvivArea])).toEqual([]);
});

const openAwake = async (page: Page, codes: number[], view: Box, name: string) => {
	await openWith(page, streetsOf(codes));
	await areasReady(page);
	await lookAt(page, view);
	await settledCamera(page);
	await expect.poll(() => stampsOn(page)).toContain(name);
	expect(await awake(page, codes)).toEqual(codes);
	await redrawn(page);
};

test('a neighbourhood awake by the sea, beside muted ones', async ({ page }) => {
	await openAwake(page, [39], neveTzedek, 'נוה צדק');
	await mapMatches(page, 'neighbourhood-awake-sea.png');
});

test('a neighbourhood awake by a park, beside muted ones', async ({ page }) => {
	await openAwake(page, [13, 32], bavli, 'בבלי');
	await mapMatches(page, 'neighbourhood-awake-park.png');
});

test('a port and a beach, both named, awake with their neighbourhood', async ({ page }) => {
	await openAwake(page, [30], oldNorthShore, 'הצפון הישן - החלק הצפוני');
	await guessStreet(page, 'המרינה');
	await guessStreet(page, 'חוף נורדאו');
	await lookAt(page, oldNorthShore);
	await settledCamera(page);
	await expect.poll(() => beachLabels(page)).toContain('המרינה');
	await redrawn(page);
	await mapMatches(page, 'neighbourhood-awake-port.png');
});

test('many neighbourhoods awake, on the map and in the share picture', async ({ page }) => {
	await openWith(page, streetsOf(many));
	await areasReady(page);
	await expect.poll(() => awake(page, many)).toEqual(many);
	await redrawn(page);
	await matchesPicture(page, 'neighbourhoods-awake-many.png');
	await shareMatchesPicture(page, 'שיתוף', 'share-fallback-awake.png');
});

test('hard mode wakes its own neighbourhoods', async ({ page }) => {
	await openWith(page, maozAviv);
	await areasReady(page);
	await expect.poll(() => awake(page, [maozAvivArea])).toEqual([maozAvivArea]);
	const mode = page.getByRole('checkbox', { name: 'מצב קשה' });
	await mode.check();
	await expect.poll(() => awake(page, [maozAvivArea])).toEqual([]);
	await mode.uncheck();
	await expect.poll(() => awake(page, [maozAvivArea])).toEqual([maozAvivArea]);
});

test('the moment a neighbourhood is complete', async ({ page }) => {
	await openWith(page, maozAviv.slice(0, 4).with(3, 2051));
	await expect(listButton(page)).toBeVisible();
	await guessStreet(page, 'קדש ברנע');
	const { zoom } = await settledCamera(page);
	expect(zoom).toBeGreaterThan(14);
	expect(zoom).toBeLessThan(15);
	await expect(page.locator('.plaque')).toContainText('כל 5 הרחובות נמצאו');
	await expect.poll(() => stampsOn(page)).toContain('מעוז אביב');
	expect(await awake(page, [maozAvivArea])).toEqual([maozAvivArea]);
	await redrawn(page);
	await matchesPicture(page, 'neighbourhood-complete.png');
	await withNeighbourhoods(page, () => page.reload());
	await expect.poll(() => awake(page, [maozAvivArea])).toEqual([maozAvivArea]);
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
		const names = await stampsOn(page);
		expect(new Set(names).size).toBe(names.length);
	});

const without = (codes: number[], guess: string) =>
	(codes.length > 0 ? streetsOf(codes) : streets.map(({ code }) => code)).filter(
		(code) => code !== streets.find(({ he }) => he === guess)?.code
	);

for (const { title, locale, codes, guess, says, left, picture } of [
	{
		title: 'one neighbourhood, while typing',
		locale: 'he-IL',
		codes: [16],
		guess: 'קדש ברנע',
		says: 'מעוז אביב',
		left: 350,
		picture: 'neighbourhood-complete-typing.png'
	},
	{
		title: 'the longest name, while typing',
		locale: 'en-US',
		codes: [48],
		guess: 'וכטנגוב',
		says: 'Academic College of Tel Aviv-Yaffo and Dakar',
		left: 350,
		picture: 'neighbourhood-complete-typing-english.png'
	},
	{
		title: '17 neighbourhoods, while typing',
		locale: 'he-IL',
		codes: [],
		guess: 'נתיבי איילון',
		says: '17 שכונות הושלמו',
		left: 350,
		picture: 'neighbourhoods-complete-typing.png'
	},
	{
		title: 'one neighbourhood, with the keyboard closed',
		locale: 'he-IL',
		codes: [16],
		guess: 'קדש ברנע',
		says: 'מעוז אביב',
		left: 0,
		picture: 'neighbourhood-complete-small-phone.png'
	}
])
	test.describe(`the sign on a small phone: ${title}`, () => {
		test.use({ locale, viewport: { width: 360, height: 640 } });

		test('the street just named is under the sign, not behind it', async ({ page }) => {
			await openWith(page, without(codes, guess));
			await expect(page.locator('.reached')).toBeVisible();
			await areasReady(page);
			if (left > 0) await openKeyboard(page, left);
			await guessStreet(page, guess);
			await settledCamera(page);
			const plaque = page.locator('.plaque');
			await expect(plaque.locator('.plaque-name')).toHaveText(says);
			const sign = await plaque.boundingBox();
			const map = await page.locator('.map').boundingBox();
			const [, , , north] = bounds(streets.find(({ he }) => he === guess)?.lines ?? []);
			expect((map?.y ?? NaN) + (await topOnMap(page, north))).toBeGreaterThan(
				(sign?.y ?? NaN) + (sign?.height ?? NaN)
			);
			if (left > 0) expect(sign?.height).toBeLessThan(40);
			await redrawn(page);
			await matchesPicture(page, picture);
		});
	});

test.describe('an English browser', () => {
	test.use({ locale: 'en-US' });

	test('the list and the stamps are in English and change with the language', async ({ page }) => {
		await openWith(page, maozAviv);
		await page.getByRole('button', { name: 'Neighbourhoods and shore' }).click();
		const list = page.getByRole('dialog');
		await expect(list.getByRole('listitem').filter({ hasText: 'Maoz Aviv' })).toContainText(
			'5 of 5'
		);
		await list.getByRole('button', { name: 'Close' }).click();
		await lookAt(page, [34.803, 32.102, 34.825, 32.121]);
		await expect.poll(() => stampsOn(page)).toContain('Maoz Aviv');
		await page.getByRole('button', { name: 'עברית' }).click();
		await expect.poll(() => stampsOn(page)).toContain('מעוז אביב');
	});

	test('a neighbourhood awake has its English name', async ({ page }) => {
		await openAwake(page, [39], neveTzedek, 'Neve Tzedek');
		await mapMatches(page, 'neighbourhood-awake-english.png');
	});
});
