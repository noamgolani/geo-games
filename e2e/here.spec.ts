import { expect, test, type Page } from '@playwright/test';
import { beachLabels, settled as settledCamera } from './map';
import { guessStreet, matchesPicture, settled } from './play';

const inCity = { longitude: 34.7748, latitude: 32.0809 };
const outside = { longitude: 34.8248, latitude: 32.0823 };

declare global {
	var asked: string[];
}

test.beforeEach(async ({ page }) => {
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await page.addInitScript(() => {
		globalThis.asked = [];
		const { getCurrentPosition, watchPosition } = Geolocation.prototype;
		Geolocation.prototype.getCurrentPosition = function counted(this: Geolocation, ...call) {
			globalThis.asked.push('getCurrentPosition');
			getCurrentPosition.apply(this, call);
		};
		Geolocation.prototype.watchPosition = function counted(this: Geolocation, ...call) {
			globalThis.asked.push('watchPosition');
			return watchPosition.apply(this, call);
		};
		const { query } = Permissions.prototype;
		Permissions.prototype.query = function counted(this: Permissions, wanted) {
			globalThis.asked.push(wanted.name);
			return query.call(this, wanted);
		};
	});
	await page.route('**/streets.*.json', (route) =>
		route.fulfill({ path: 'src/lib/sample-streets.json' })
	);
	await page.goto('/');
	await settled(page);
	await page.getByRole('button', { name: 'הבנתי' }).click();
});

const button = (page: Page) => page.getByRole('button', { name: 'הצגת המיקום שלי' });

const dots = (page: Page) =>
	page.locator('.map').evaluate((element) => {
		const { map } = element as HTMLElement & { map: import('maplibre-gl').Map };
		return map.getLayer('here') ? map.queryRenderedFeatures({ layers: ['here'] }).length : 0;
	});

const names = (page: Page) =>
	page.locator('.map').evaluate((element) => {
		const { map } = element as HTMLElement & { map: import('maplibre-gl').Map };
		return map.queryRenderedFeatures({ layers: ['labels'] }).length;
	});

test('loading and playing never ask for the location', async ({ page }) => {
	await guessStreet(page, 'דיזנגוף');
	await expect(button(page)).toHaveAttribute('aria-pressed', 'false');
	expect(await page.evaluate(() => globalThis.asked)).toEqual([]);
});

test('the button has a name in both languages', async ({ page }) => {
	await expect(button(page)).toBeVisible();
	await page.getByRole('button', { name: 'English' }).click();
	await expect(page.getByRole('button', { name: 'Show my location' })).toBeVisible();
});

test.describe('with the permission given', () => {
	test.use({ permissions: ['geolocation'], geolocation: inCity });

	test('inside the city a dot shows, the map moves there, and nothing gives a name away', async ({
		page
	}) => {
		const address = page.url();
		const saved = await page.evaluate(() => JSON.stringify(localStorage));
		await button(page).click();
		await expect(page.getByText('הנקודה הכחולה היא אתם')).toBeVisible();
		await expect(button(page)).toHaveAttribute('aria-pressed', 'true');
		const { zoom, view } = await settledCamera(page);
		await settled(page);
		expect(zoom).toBeCloseTo(15, 3);
		expect(((view[0] ?? 0) + (view[2] ?? 0)) / 2).toBeCloseTo(inCity.longitude, 4);
		await expect.poll(() => dots(page)).toBeGreaterThan(0);
		expect(await names(page)).toBe(0);
		expect(await beachLabels(page)).toEqual([]);
		expect(page.url()).toBe(address);
		expect(await page.evaluate(() => JSON.stringify(localStorage))).toBe(saved);
		await matchesPicture(page, 'location-shown.png');
		await button(page).click();
		await expect(button(page)).toHaveAttribute('aria-pressed', 'false');
		await expect.poll(() => dots(page)).toBe(0);
	});

	test('a location script that fails to load says so, and the next tap tries again', async ({
		page
	}) => {
		const scripts = '**/_app/immutable/**/*.js';
		await page.route(scripts, (route) => route.abort());
		await button(page).click();
		await expect(page.getByText('הטעינה נכשלה. נסו שוב')).toBeVisible();
		await expect(button(page)).toHaveAttribute('aria-pressed', 'false');
		expect(await page.evaluate(() => globalThis.asked)).toEqual([]);
		await page.unroute(scripts);
		await button(page).click();
		await expect(page.getByText('הנקודה הכחולה היא אתם')).toBeVisible();
		await expect(button(page)).toHaveAttribute('aria-pressed', 'true');
	});
});

test.describe('on the real city', () => {
	test.use({ permissions: ['geolocation'], geolocation: inCity });

	test('the dot stands out among the streets of the real city, in English', async ({ page }) => {
		await page.unroute('**/streets.*.json');
		await page.reload();
		await settled(page);
		await page.getByRole('button', { name: 'English' }).click();
		await guessStreet(page, 'Dizengoff');
		await page.getByRole('button', { name: 'Show my location' }).click();
		await expect(page.getByText('The blue dot is you')).toBeVisible();
		await settledCamera(page);
		await expect.poll(() => dots(page)).toBeGreaterThan(0);
		await matchesPicture(page, 'location-among-streets-english.png');
	});
});

test.describe('with the player outside the city', () => {
	test.use({ permissions: ['geolocation'], geolocation: outside });

	test('a line says so and the map stays', async ({ page }) => {
		const before = await settledCamera(page);
		await button(page).click();
		const line = page.getByText('אתם מחוץ למפה');
		await expect(line).toBeVisible();
		await expect(line).toHaveCSS('color', 'rgb(92, 87, 77)');
		expect(await settledCamera(page)).toEqual(before);
		expect(await dots(page)).toBe(0);
		await expect(button(page)).toHaveAttribute('aria-pressed', 'false');
		await matchesPicture(page, 'location-outside.png');
	});
});

test.describe('with the permission refused', () => {
	test.use({ permissions: [] });

	test('a line says so and the button can be tried again', async ({ page }) => {
		await button(page).click();
		const line = page.getByText('המיקום לא התקבל. בדקו את ההרשאה ונסו שוב');
		await expect(line).toBeVisible();
		await expect(line).toHaveCSS('color', 'rgb(29, 28, 25)');
		await expect(button(page)).toBeEnabled();
		await matchesPicture(page, 'location-refused.png');
		await button(page).click();
		await expect.poll(() => page.evaluate(() => globalThis.asked.length)).toBe(2);
	});
});
