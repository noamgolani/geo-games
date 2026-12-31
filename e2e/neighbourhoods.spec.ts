import { expect, type Page, test } from '@playwright/test';
import {
	areasReady,
	awake,
	beachLabels,
	camera,
	expectInside,
	landmarkLabels,
	lookAt,
	redrawn,
	settled as settledCamera,
	stampsOn
} from './map';
import { openWith, streets, streetsOf, withNeighbourhoods } from './neighbourhoods';
import { guessStreet, mapMatches, matchesPicture, shareMatchesPicture } from './play';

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
const maozAvivBox: Box = [34.8106, 32.1068, 34.8169, 32.1138];
const bavli: Box = [34.788, 32.088, 34.812, 32.106];
const kikarHaMedina: Box = [34.781, 32.0785, 34.799, 32.0965];
const university: Box = [34.796, 32.105, 34.814, 32.123];
const holonBusinessArea: Box = [34.764, 32.029, 34.782, 32.047];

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
	await openWith(page, [...streetsOf(small), ...streetsOf([3]).slice(0, 3)]);
	await listButton(page).click();
	await expect(page.getByRole('dialog').getByRole('listitem').nth(4)).toBeVisible();
	await matchesPicture(page, 'neighbourhood-list.png');
});

test('a long list of neighbourhoods, scrolled part way down', async ({ page }) => {
	await openWith(page, streetsOf(many));
	await areasReady(page);
	await listButton(page).click();
	const list = page.getByRole('dialog');
	const rows = list.getByRole('listitem');
	await expect(rows.nth(many.length)).toBeAttached();
	await list.evaluate((dialog) => {
		const row = dialog.querySelectorAll('li')[4]?.getBoundingClientRect();
		if (!row) throw new Error('the list is too short to scroll');
		dialog.scrollTop = Math.round(row.top + row.height / 2 - dialog.getBoundingClientRect().top);
	});
	await expect(rows.first()).not.toBeInViewport();
	await expect(rows.nth(4)).toBeInViewport();
	await expect(rows.last()).not.toBeInViewport();
	await matchesPicture(page, 'neighbourhood-list-scrolled.png');
});

const expectAtMaozAviv = async (page: Page) => {
	const { view, limit, zoom, minZoom, maxZoom } = await settledCamera(page);
	const [west = 0, south = 0, east = 0, north = 0] = view;
	const center = [(west + east) / 2, (south + north) / 2];
	expectInside([...center, ...center], maozAvivBox);
	expectInside(maozAvivBox, view);
	expectInside(view, limit);
	expect(zoom).toBeGreaterThan(13);
	expect(zoom).toBeGreaterThanOrEqual(minZoom);
	expect(zoom).toBeLessThanOrEqual(maxZoom);
};

for (const hard of [false, true])
	test(`a pressed row closes the list and shows its neighbourhood${hard ? ', in hard mode' : ''}`, async ({
		page
	}) => {
		await openWith(page, maozAviv.slice(0, hard ? 5 : 3), hard);
		await listButton(page).click();
		const row = page.getByRole('dialog').getByRole('button', { name: /^מעוז אביב/u });
		await expect(row).toHaveAccessibleName(hard ? /5 מתוך 5$/u : /3 מתוך 5$/u);
		const box = await row.boundingBox();
		expect(box?.height).toBeGreaterThanOrEqual(44);
		await row.click();
		await expect(page.getByRole('dialog')).toBeHidden();
		await expect(listButton(page)).toBeFocused();
		await expectAtMaozAviv(page);
	});

test('a row pressed from the keyboard flies when motion is allowed', async ({ page }) => {
	await openWith(page, maozAviv);
	await page.emulateMedia({ reducedMotion: 'no-preference' });
	await listButton(page).focus();
	await page.keyboard.press('Enter');
	const row = page.getByRole('dialog').getByRole('button', { name: /^מעוז אביב/u });
	await expect(row).toBeVisible();
	await expect(page.getByRole('dialog').getByRole('button', { name: /^קו החוף/u })).toBeEnabled();
	await page.keyboard.press('Tab');
	await page.keyboard.press('Tab');
	await expect(row).toBeFocused();
	await page.keyboard.press('Enter');
	await expect(listButton(page)).toBeFocused();
	await expectAtMaozAviv(page);
});

test('the shore row shows the whole shore again', async ({ page }) => {
	await openWith(page, maozAviv);
	await lookAt(page, maozAvivBox);
	const near = await settledCamera(page);
	await listButton(page).click();
	await page
		.getByRole('dialog')
		.getByRole('button', { name: /^קו החוף/u })
		.click();
	await expect.poll(async () => (await camera(page)).zoom).toBeLessThan(near.zoom - 1);
	const { view } = await settledCamera(page);
	expectInside([34.7422, 32.0327, 34.8024, 32.146], view);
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

test('Kikar HaMedina awake has its name once, above the mark of the square', async ({ page }) => {
	await openAwake(page, [34], kikarHaMedina, 'כיכר המדינה');
	expect(await landmarkLabels(page)).not.toContain('כיכר המדינה');
	await mapMatches(page, 'neighbourhood-awake-kikar-hamedina.png');
	await lookAt(page, [34.773, 32.071, 34.807, 32.105]);
	expect((await settledCamera(page)).zoom).toBeLessThan(13.2);
	await redrawn(page);
	expect(await stampsOn(page)).toContain('כיכר המדינה');
	expect(await landmarkLabels(page)).not.toContain('כיכר המדינה');
});

test('the Holon business area awake has its name on one line', async ({ page }) => {
	await openAwake(page, [51], holonBusinessArea, 'אזור תעסוקה חולון');
	await mapMatches(page, 'neighbourhood-awake-holon-business-area.png');
});

test('a port and a beach, both named, awake with their neighbourhood', async ({ page }) => {
	await openAwake(page, [30], oldNorthShore, 'הצפון הישן – צפון');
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
	await expect(page.locator('.plaque')).toContainText('כל 5 השמות נמצאו');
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

test.describe('an English browser', () => {
	test.use({ locale: 'en-US' });

	test('the list and the stamps are in English and change with the language', async ({ page }) => {
		await openWith(page, maozAviv);
		await page.getByRole('button', { name: 'Neighbourhoods and shore' }).click();
		const list = page.getByRole('dialog');
		await expect(list.getByRole('listitem').filter({ hasText: 'Maoz Aviv' })).toContainText(
			'5 of 5'
		);
		await expect(list.getByRole('button', { name: /^Maoz Aviv/u })).toHaveAccessibleName(
			'Maoz Aviv 5 of 5'
		);
		await list.getByRole('button', { name: 'Close' }).click();
		await lookAt(page, [34.803, 32.102, 34.825, 32.121]);
		await expect.poll(() => stampsOn(page)).toContain('Maoz Aviv');
		await page.getByRole('button', { name: 'עברית' }).click();
		await expect.poll(() => stampsOn(page)).toContain('מעוז אביב');
	});

	test('the list of neighbourhoods and the shore in English', async ({ page }) => {
		await openWith(page, [...streetsOf(small), ...streetsOf([3]).slice(0, 3)]);
		await areasReady(page);
		await page.getByRole('button', { name: 'Neighbourhoods and shore' }).click();
		await expect(page.getByRole('dialog').getByRole('listitem').nth(4)).toBeVisible();
		await matchesPicture(page, 'neighbourhood-list-english.png');
	});

	test('a neighbourhood awake has its English name', async ({ page }) => {
		await openAwake(page, [39], neveTzedek, 'Neve Tzedek');
		await mapMatches(page, 'neighbourhood-awake-english.png');
	});

	test('the university area awake has its name once, above the mark', async ({ page }) => {
		await openAwake(page, [11], university, 'Tel Aviv University');
		expect(await landmarkLabels(page)).not.toContain('Tel Aviv University');
		await mapMatches(page, 'neighbourhood-awake-university-english.png');
	});
});
