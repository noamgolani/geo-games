import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import type { PackedStreets } from '../src/lib/streets';
import { areasReady } from './map';
import { separateBoxes } from './play';

const packedStreets: PackedStreets = JSON.parse(readFileSync('static/streets.json', 'utf8'));

const mapDrawn = (page: Page) =>
	expect(page.locator('.map')).toHaveAttribute('aria-busy', 'false', { timeout: 15_000 });

const countLoads = (page: Page) => {
	const loads: string[] = [];
	page.on('request', (request) => {
		if (request.isNavigationRequest()) loads.push(request.url());
	});
	return loads;
};

test('the page keeps its styles when no stylesheet can be loaded', async ({ page }) => {
	const asked: string[] = [];
	await page.route('**/*.css', (route) => {
		asked.push(route.request().url());
		return route.abort();
	});
	await page.goto('/');
	await mapDrawn(page);
	await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(235, 228, 211)');
	expect(asked).toEqual([]);
});

test('a start script that fails once is loaded again without the player', async ({ page }) => {
	const loads = countLoads(page);
	await page.route('**/entry/start.*.js', (route) =>
		loads.length === 1 && route.request().resourceType() !== 'fetch'
			? route.abort()
			: route.continue()
	);
	await page.goto('/');
	await mapDrawn(page);
	expect(loads).toHaveLength(2);
	await expect(page.getByRole('alert')).toBeHidden();
});

for (const [file, address] of [
	['start script', '**/entry/app.*.js'],
	['street file', '**/streets.*.json']
] as const)
	test(`a ${file} missing for 6 seconds after a deploy loads without the player`, async ({
		page
	}) => {
		const loads = countLoads(page);
		let firstAsked = 0;
		await page.route(address, (route) => {
			firstAsked ||= Date.now();
			return Date.now() - firstAsked < 6000
				? route.fulfill({ status: 404, contentType: 'text/html', body: '<!doctype html>' })
				: route.continue();
		});
		await page.goto('/');
		await expect.poll(() => loads.length, { timeout: 15_000 }).toBe(2);
		expect(Date.now() - firstAsked).toBeGreaterThanOrEqual(6000);
		await mapDrawn(page);
		await expect(page.getByRole('alert')).toBeHidden();
		expect(loads).toHaveLength(2);
	});

test('a start script that keeps failing reloads the page twice and then says so', async ({
	page
}) => {
	const loads = countLoads(page);
	await page.route('**/entry/start.*.js', (route) =>
		route.request().resourceType() === 'fetch' ? route.continue() : route.abort()
	);
	await page.goto('/');
	const notice = page.getByRole('alert');
	await expect(notice).toContainText('המשחק לא נטען', { useInnerText: true, timeout: 20_000 });
	expect(loads).toHaveLength(3);
	await page.evaluate(() => document.fonts.ready);
	await separateBoxes(page);
	await expect(page).toHaveScreenshot('not-loaded.png');
	await page.unroute('**/entry/start.*.js');
	await notice.getByRole('button', { name: 'לטעון שוב' }).click();
	await mapDrawn(page);
	expect(loads).toHaveLength(4);
});

test('a street file that arrives damaged reloads the page twice and then says so', async ({
	page
}) => {
	const loads = countLoads(page);
	await page.route('**/streets.*.json', async (route) => {
		const response = await route.fetch();
		const packed = await response.json();
		await route.fulfill({ json: { ...packed, steps: packed.steps.slice(0, 1000) } });
	});
	await page.goto('/');
	const notice = page.getByRole('alert');
	await expect(notice).toContainText('המשחק לא נטען', { useInnerText: true, timeout: 20_000 });
	expect(loads).toHaveLength(3);
	await page.unroute('**/streets.*.json');
	await notice.getByRole('button', { name: 'לטעון שוב' }).click();
	await mapDrawn(page);
});

test('a street file that stays missing leads to the notice within 15 seconds', async ({ page }) => {
	const loads = countLoads(page);
	await page.route('**/streets.*.json', (route) =>
		route.fulfill({ status: 404, contentType: 'text/html', body: '<!doctype html>' })
	);
	await page.goto('/');
	await expect(page.getByRole('alert')).toContainText('המשחק לא נטען', {
		useInnerText: true,
		timeout: 15_000
	});
	expect(loads).toHaveLength(1);
});

for (const [state, answer] of [
	['is gone', { status: 404, contentType: 'text/html', body: '<!doctype html>' }],
	['has another format', { json: { ...packedStreets, rest: packedStreets.rest.repeat(2) } }]
] as const)
	test(`a page from before a deploy whose street file ${state} opens the new version with the saved run`, async ({
		page
	}) => {
		const loads = countLoads(page);
		const refused: string[] = [];
		const saved = JSON.stringify({ named: [854, 842, 994, 902], beaches: [] });
		await page.addInitScript((run) => {
			if (!sessionStorage.getItem('reloaded')) localStorage.setItem('geo-games:progress', run);
		}, saved);
		await page.route(/\/$|\.js$/u, async (route) => {
			const request = route.request();
			if (
				loads.length > 1 ||
				(request.resourceType() === 'fetch' && !request.url().endsWith('.js'))
			)
				return route.continue();
			const response = await route.fetch();
			const body = (await response.text()).replaceAll(
				/streets\.[\w-]+\.json/gu,
				'streets.before.json'
			);
			await route.fulfill({ response, body });
		});
		await page.route('**/streets.before.json', (route) => {
			refused.push(route.request().url());
			return route.fulfill(answer);
		});
		await page.goto('/');
		await expect.poll(() => loads.length, { timeout: 15_000 }).toBe(2);
		await mapDrawn(page);
		await expect(page.getByRole('status')).toContainText(' 4 מתוך 2,445 ');
		await expect(page.getByRole('alert')).toBeHidden();
		expect(refused).not.toEqual([]);
		expect(loads).toHaveLength(2);
		expect(await page.evaluate(() => localStorage.getItem('geo-games:progress'))).toBe(saved);
	});

test('a running game whose data file is gone reloads when a new version is out', async ({
	page
}) => {
	const loads = countLoads(page);
	await page.route('**/areas.*.json', (route) =>
		loads.length === 1
			? route.fulfill({ status: 404, contentType: 'text/html', body: '<!doctype html>' })
			: route.continue()
	);
	await page.route('/', async (route) => {
		if (route.request().isNavigationRequest()) return route.continue();
		const response = await route.fetch();
		const body = (await response.text()).replaceAll('/entry/app.', '/entry/./app.');
		await route.fulfill({ response, body });
	});
	await page.goto('/');
	await expect.poll(() => loads.length, { timeout: 15_000 }).toBe(2);
	await mapDrawn(page);
	await areasReady(page);
	expect(loads).toHaveLength(2);
});

test('a run link whose script fails to load is back in the address, and opens after a reload', async ({
	page
}) => {
	await page.goto('/');
	await mapDrawn(page);
	await page.route('**/_app/immutable/**/*.js', (route) => route.abort());
	await page.evaluate(() => {
		location.hash = '#run=1broken';
	});
	await expect(page.getByRole('button', { name: 'לא הצלחנו לפתוח את הקישור' })).toBeVisible();
	await expect(page).toHaveURL('/#run=1broken');
	await page.unroute('**/_app/immutable/**/*.js');
	await page.reload();
	await expect(page.getByText('הקישור פגום או חלקי')).toBeVisible({ timeout: 15_000 });
	await expect(page).toHaveURL('/');
});

const openHeldBack = async (page: Page) => {
	const held = Promise.withResolvers<void>();
	await page.route('**/streets.*.json', async (route) => {
		await held.promise;
		await route.continue();
	});
	await page.clock.install();
	await page.goto('/', { waitUntil: 'commit' });
	await expect(page.getByRole('checkbox')).toBeDisabled();
	await page.clock.fastForward(20_000);
	return held;
};

test('a street file held back for 30 seconds says so, and the words leave when it arrives', async ({
	page
}) => {
	const held = await openHeldBack(page);
	const notice = page.getByRole('alert');
	await expect(notice).toBeHidden();
	await page.clock.fastForward(10_000);
	await expect(notice).toContainText('עדיין טוענים. אולי החיבור איטי.', { useInnerText: true });
	await expect(notice).not.toContainText('המשחק לא נטען', { useInnerText: true });
	await page.evaluate(() => document.fonts.ready);
	await separateBoxes(page);
	await expect(page).toHaveScreenshot('slow-start.png');
	held.resolve();
	await mapDrawn(page);
	await expect(notice).toBeHidden();
});

for (const [phone, width, height, mapStart] of [
	['turned', 874, 338, 360],
	['short', 360, 560, 0]
] as const)
	test(`on a ${phone} phone the notice is on the map and above the how-to-play note`, async ({
		page
	}) => {
		await page.setViewportSize({ width, height });
		await page.addInitScript(() => localStorage.setItem('language', 'en'));
		await openHeldBack(page);
		await page.clock.fastForward(10_000);
		const notice = page.getByRole('alert');
		await expect(notice).toContainText('Still loading.', { useInnerText: true });
		await page.evaluate(() => document.fonts.ready);
		await separateBoxes(page);
		const [box, note] = await Promise.all(
			[notice, page.locator('.note')].map((part) => part.boundingBox())
		);
		expect(box?.x).toBeGreaterThan(mapStart);
		expect((box?.y ?? NaN) + (box?.height ?? NaN)).toBeLessThan(note?.y ?? NaN);
		await expect(page).toHaveScreenshot(`slow-start-${phone}.png`);
	});

test('the notice is hidden once the map is there, and shown when the map failed', async ({
	page
}) => {
	await page.goto('/');
	await mapDrawn(page);
	const notice = page.locator('.unloaded');
	await notice.evaluate((element) => element.removeAttribute('hidden'));
	await expect(notice).toBeHidden();
	await page.locator('.map').evaluate((element) => element.toggleAttribute('data-failed', true));
	await expect(notice).toBeVisible();
});

test('a map library that fails once is loaded again without the player', async ({ page }) => {
	const loads = countLoads(page);
	await page.route('**/_app/immutable/chunks/*.js', async (route) => {
		if (loads.length > 1 || route.request().resourceType() === 'fetch') return route.continue();
		const response = await route.fetch();
		return (await response.text()).includes('maplibregl-canvas')
			? route.abort()
			: route.fulfill({ response });
	});
	await page.goto('/');
	await expect.poll(() => loads.length, { timeout: 15_000 }).toBe(2);
	await mapDrawn(page);
});

test('an error in the running game shows the error page in both languages', async ({ page }) => {
	await page.addInitScript(() => {
		Object.defineProperty(visualViewport, 'addEventListener', {
			value: () => {
				throw new Error('broken on purpose');
			}
		});
	});
	await page.goto('/');
	await expect(page.getByRole('heading')).toHaveText('משהו השתבש. טענו את הדף מחדש');
	await expect(page.getByText('Something went wrong. Reload the page')).toBeVisible();
	await expect(page.locator('.map')).toHaveCount(0);
	await expect(page.getByRole('alert')).toBeHidden();
	await page.evaluate(() => document.fonts.ready);
	await expect(page).toHaveScreenshot('error-page.png');
	const loaded = page.waitForEvent('load');
	await page.getByRole('link', { name: 'Reload the page' }).click();
	await loaded;
});
