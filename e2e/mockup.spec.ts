import { expect, type Page, test } from '@playwright/test';
import { areasReady, awake, lookAt, redrawn } from './map';
import { openWith, streets, streetsOf } from './neighbourhoods';
import { mapMatches, openKeyboard } from './play';

test.use({ deviceScaleFactor: 3 });

const many = [
	3, 8, 9, 10, 11, 12, 13, 16, 19, 20, 22, 23, 27, 28, 29, 30, 32, 36, 37, 38, 39, 41, 42
];
const oneStreetLeft = 801;
const nearlyAll = streets.map(({ code }) => code).filter((code) => code !== oneStreetLeft);
const levTelAviv = 37;
type Box = Parameters<typeof lookAt>[1];
const wholeCity: Box = [34.742, 32.029, 34.852, 32.147];
const towerAndBusStation: Box = [34.763, 32.052, 34.785, 32.068];
const universityAndLunaPark: Box = [34.799, 32.103, 34.817, 32.117];

const picture = async (page: Page, named: number[], box: Box, name: string, keyboard = false) => {
	await openWith(page, named);
	await areasReady(page);
	await expect.poll(() => awake(page, [levTelAviv])).toEqual([levTelAviv]);
	if (keyboard) await openKeyboard(page, 350);
	await lookAt(page, box);
	await redrawn(page);
	await mapMatches(page, name, 'device');
};

test('mock-up: city names, many neighbourhoods awake', async ({ page }) => {
	await picture(page, streetsOf(many), wholeCity, 'mockup-city-names-many.png');
});

test('mock-up: city names, nearly every neighbourhood awake', async ({ page }) => {
	await picture(page, nearlyAll, wholeCity, 'mockup-city-names-all.png');
});

test('mock-up: a landmark disc on awake ground and one on grey ground', async ({ page }) => {
	await picture(page, streetsOf(many), towerAndBusStation, 'mockup-disc-tower-and-bus.png');
});

test('mock-up: landmark discs on awake ground beside the park', async ({ page }) => {
	await picture(page, streetsOf(many), universityAndLunaPark, 'mockup-disc-university.png');
});

test('mock-up: the same two landmarks with the paper disc of today', async ({ page }) => {
	await page.addInitScript(() => {
		const { prototype } = OffscreenCanvasRenderingContext2D;
		const fill: () => void = prototype.fill;
		prototype.fill = function (this: OffscreenCanvasRenderingContext2D) {
			this.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--paper');
			fill.call(this);
		};
	});
	await picture(page, streetsOf(many), universityAndLunaPark, 'mockup-disc-university-today.png');
});

test.describe('in English', () => {
	test.use({ locale: 'en-US' });

	test('mock-up: city names, nearly every neighbourhood awake', async ({ page }) => {
		await picture(page, nearlyAll, wholeCity, 'mockup-city-names-all-english.png');
	});
});

test.describe('on a small phone', () => {
	test.use({ viewport: { width: 360, height: 640 } });

	test('mock-up: city names while typing', async ({ page }) => {
		await picture(page, nearlyAll, wholeCity, 'mockup-city-names-typing.png', true);
	});
});
