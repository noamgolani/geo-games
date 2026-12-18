import { devices, expect, test } from '@playwright/test';
import { camera, dragBy, expectInside, settled, zoomAllTheWay } from './map';

const city = [34.742_79, 32.029_33, 34.848_47, 32.144_52];
const cityCentre = [(city[0] + city[2]) / 2, (city[1] + city[3]) / 2];
const holtzberg = [34.743_97, 32.029_33, 34.749_91, 32.032_77];

const phone = devices['Pixel 7'].deviceScaleFactor;

const screens = [
	['phone portrait', 412, 915, phone],
	['phone landscape', 915, 412, phone],
	['wide window', 1600, 900, 1]
] as const;

for (const [name, width, height, deviceScaleFactor] of screens) {
	test.describe(() => {
		test.use({ deviceScaleFactor });
		test(`in a ${name} the player cannot zoom out past the whole city or pan it off the screen`, async ({
			page
		}) => {
			test.slow();
			await page.goto('/');
			await expect(page.locator('.map')).toHaveAttribute('aria-busy', 'false', { timeout: 15_000 });
			await page.setViewportSize({ width, height });
			const out = await zoomAllTheWay(page, 'out');
			expectInside(city, out.view);
			const panned = await dragBy(page, 0.4);
			expectInside(panned.view, panned.limit);
			expectInside([...cityCentre, ...cityCentre], panned.view);
			const back = await dragBy(page, -0.45);
			expectInside(back.view, back.limit);
			expectInside([...cityCentre, ...cityCentre], back.view);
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
