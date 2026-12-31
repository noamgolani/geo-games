import { expect, type Page, test } from '@playwright/test';
import type { Map } from 'maplibre-gl';
import { areasReady, awake, lookAt, redrawn, settled as settledCamera, stampsOn } from './map';
import { openWith, streetsOf } from './neighbourhoods';
import { guessStreet, mapMatches, matchesPicture } from './play';

type Box = Parameters<typeof lookAt>[1];
const wholeCity: Box = [34.742, 32.029, 34.852, 32.147];
const ganMeir: Box = [34.7706, 32.0708, 34.7757, 32.0764];
const charlesClore: Box = [34.7555, 32.0595, 34.7665, 32.0695];
const alongTheYarkon: Box = [34.775, 32.085, 34.83, 32.115];
const centre: Box = [34.755, 32.055, 34.785, 32.085];
const many = [3, 8, 9, 10, 11, 12, 16, 19, 20, 22, 23, 27, 28, 29, 30, 32, 36, 37, 38, 39, 41, 42];
const yarkonNeighbourhood = 13;
const oldNorth = 30;
const kingGeorge = ['דיזנגוף', "המלך ג'ורג'", 'בוגרשוב'];
const someGardens = ['פארק הירקון', 'גן מאיר', "גן צ'רלס קלור", 'גן העצמאות', 'פארק דרום'];
const savedGardens = [2825, 231, 337, 140, 2826];

const guessAll = (page: Page, names: string[]) =>
	names.reduce((done, name) => done.then(() => guessStreet(page, name)), Promise.resolve());

const line = (page: Page) => page.locator('form p');

const showMap = async (page: Page, box: Box) => {
	await areasReady(page);
	await lookAt(page, box);
	await settledCamera(page);
	await redrawn(page);
};

const gardenNamesOn = (page: Page) =>
	page.locator('.map').evaluate((element) => {
		const { map } = element as HTMLElement & { map: Map };
		return map
			.queryRenderedFeatures({ layers: ['garden-labels'] })
			.map(({ properties }) => String(properties.garden))
			.toSorted();
	});

type Options = { saved?: number[]; parkAwake?: boolean; stamps?: string[]; gardens?: string[] };

const gardensBeside = (
	codes: number[],
	names: string[],
	box: Box,
	picture: string,
	{ saved = [], parkAwake, stamps = [], gardens }: Options = {}
) =>
	test(`mock-up: ${picture}`, async ({ page }) => {
		await openWith(page, streetsOf(codes), false, saved);
		await guessAll(page, names);
		await showMap(page, box);
		if (parkAwake !== undefined)
			await expect.poll(() => awake(page, [yarkonNeighbourhood])).toHaveLength(Number(parkAwake));
		await expect.poll(() => stampsOn(page)).toEqual(expect.arrayContaining(stamps));
		if (gardens) await expect.poll(() => gardenNamesOn(page)).toEqual(gardens.toSorted());
		await mapMatches(page, `mockup-${picture}.png`, 'device');
	});

test.describe('on the map', () => {
	test.use({ deviceScaleFactor: 3 });

	gardensBeside([], [], wholeCity, '1a-yarkon-park-not-named');
	gardensBeside([], ['פארק הירקון'], wholeCity, '1b-yarkon-park-named');
	gardensBeside([], kingGeorge, ganMeir, '1c-gan-meir-not-named');
	gardensBeside([], [...kingGeorge, 'גן מאיר'], ganMeir, '1d-gan-meir-named');
	gardensBeside(
		[],
		["גן צ'רלס קלור", 'חוף הדולפינריום'],
		charlesClore,
		'1e-named-garden-beside-a-named-beach'
	);
	gardensBeside(many, [], wholeCity, '4a-names-whole-city', {
		saved: savedGardens,
		parkAwake: true,
		gardens: ['פארק הירקון']
	});
	gardensBeside(
		many.filter((code) => code !== oldNorth),
		[],
		alongTheYarkon,
		'4b-names-along-the-yarkon',
		{ saved: savedGardens, parkAwake: false, gardens: ['פארק הירקון'] }
	);
	gardensBeside(many, [], alongTheYarkon, '4c-one-name-when-the-neighbourhood-has-it', {
		saved: savedGardens,
		parkAwake: true,
		stamps: ['פארק הירקון'],
		gardens: []
	});
	gardensBeside(many, [], centre, '4d-names-in-the-centre', {
		saved: savedGardens,
		gardens: ['גן מאיר', "גן צ'רלס קלור"]
	});
});

test('mock-up: a name that names a garden', async ({ page }) => {
	await openWith(page, []);
	await guessStreet(page, 'פארק הירקון');
	await expect(line(page)).toHaveText('פארק הירקון · גנים 1/15');
	await expect(page.getByRole('status')).toHaveText('0 ק״מ, 0% מהעיר, 0 מתוך 2,445 רחובות');
	await matchesPicture(page, 'mockup-2a-line-garden.png');
});

test('mock-up: one name for a street and a park', async ({ page }) => {
	await openWith(page, []);
	await guessStreet(page, 'הירקון');
	await expect(line(page)).toHaveText('הירקון · 3.6 ק״מ · וגם פארק הירקון');
	await matchesPicture(page, 'mockup-2b-line-street-and-park.png');
});

test('mock-up: a street and a garden with the very same name', async ({ page }) => {
	await openWith(page, []);
	await guessStreet(page, 'גן מאיר');
	await expect(line(page)).toHaveText('גן מאיר · 0.08 ק״מ · וגם הגן עצמו');
	await matchesPicture(page, 'mockup-2c-line-same-name.png');
});

test('mock-up: gardens have their own row and count', async ({ page }) => {
	await openWith(page, streetsOf([12, 16, 20]));
	await guessAll(page, [...someGardens, 'חוף גורדון']);
	await page.getByRole('button', { name: 'שכונות וקו החוף' }).click();
	const rows = page.getByRole('dialog').getByRole('listitem');
	await expect(rows.nth(1)).toHaveText(/גנים ופארקים\s*5 מתוך 15/u);
	await matchesPicture(page, 'mockup-3-count-in-the-list.png');
});

test.describe('in English', () => {
	test.use({ locale: 'en-US' });

	test('mock-up: a name that names a garden', async ({ page }) => {
		await openWith(page, []);
		await guessStreet(page, 'Yarkon Park');
		await expect(line(page)).toHaveText('Yarkon Park · gardens 1 of 15');
		await matchesPicture(page, 'mockup-2d-line-garden-english.png');
	});
});
