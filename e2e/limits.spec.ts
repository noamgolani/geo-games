import { readFileSync } from 'node:fs';
import { devices, expect, test } from '@playwright/test';
import type { StreetFile } from '../src/lib/streets.ts';
import { camera, dragBy, expectInside, settled, zoomAllTheWay } from './map';

const file: StreetFile = JSON.parse(readFileSync('static/streets.json', 'utf8'));

const extent = (lines: [number, number][][]) => {
	const box = [Infinity, Infinity, -Infinity, -Infinity];
	for (const line of lines)
		for (const [lng, lat] of line) {
			box[0] = Math.min(box[0], lng);
			box[1] = Math.min(box[1], lat);
			box[2] = Math.max(box[2], lng);
			box[3] = Math.max(box[3], lat);
		}
	return box;
};

const city = extent(file.streets.flatMap((street) => street.lines));
const holtzberg = extent(file.streets.find((street) => street.code === 3823)?.lines ?? []);

const phone = devices['Pixel 7'].deviceScaleFactor;

const screens = [
	['phone portrait', 412, 915, phone],
	['phone landscape', 915, 412, phone],
	['wide window', 1600, 900, 1]
] as const;

for (const [name, width, height, deviceScaleFactor] of screens) {
	test.describe(() => {
		test.use({ deviceScaleFactor });
		test(`in a ${name} the player cannot zoom out past the whole city, and panning keeps the whole city on screen at the minimum zoom and the view inside the opening view when zoomed in`, async ({
			page
		}) => {
			test.slow();
			await page.goto('/');
			await expect(page.locator('.map')).toHaveAttribute('aria-busy', 'false', { timeout: 15_000 });
			await page.setViewportSize({ width, height });
			const out = await zoomAllTheWay(page, 'out');
			expectInside(city, out.view);
			const panned = await dragBy(page, 0.4);
			expectInside(city, panned.view);
			const back = await dragBy(page, -0.45);
			expectInside(city, back.view);
			await page.mouse.wheel(0, -500);
			await settled(page);
			const zoomedIn = await dragBy(page, 0.45);
			expect(zoomedIn.zoom).toBeGreaterThan(out.zoom);
			expectInside(zoomedIn.view, zoomedIn.limit);
			expectInside(zoomedIn.limit, out.view);
		});
	});
}

test('the player cannot zoom in past the maximum zoom', async ({ page }) => {
	await page.goto('/');
	await expect(page.locator('.map')).toHaveAttribute('aria-busy', 'false', { timeout: 15_000 });
	const zoomed = await zoomAllTheWay(page, 'in');
	expect(zoomed.maxZoom).toBe(16);
	await page.mouse.wheel(0, -1000);
	expect((await settled(page)).zoom).toBeCloseTo(16, 6);
});

test('a guess for a street in the corner of the city flies to it and shows it whole', async ({
	page
}) => {
	await page.goto('/');
	await expect(page.locator('.map')).toHaveAttribute('aria-busy', 'false', { timeout: 15_000 });
	await page.getByLabel('שם רחוב').fill('שמחה הולצברג');
	await page.getByLabel('שם רחוב').press('Enter');
	await expect.poll(async () => (await camera(page)).zoom).toBeGreaterThan(14);
	const landed = await settled(page);
	expectInside(holtzberg, landed.view);
	expectInside(landed.view, landed.limit);
});
