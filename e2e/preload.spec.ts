import { expect, test } from '@playwright/test';
import type { Map } from 'maplibre-gl';
import { areasReady } from './map';

test('each data file is asked for once, by the hashed name the page was built with', async ({
	page
}) => {
	const downloads: string[] = [];
	await page.route(/\.json$/u, async (route) => {
		downloads.push(new URL(route.request().url()).pathname);
		await route.continue();
	});
	await page.goto('/');
	const map = page.locator('.map');
	await expect(map).toHaveClass(/sea/u, { timeout: 15_000 });
	await expect(map).toHaveAttribute('aria-busy', 'false', { timeout: 15_000 });
	await expect(page.locator('link[rel="preload"][as="fetch"]')).toHaveCount(6);
	await areasReady(page);
	await expect.poll(() => downloads.length).toBe(6);
	expect(downloads.toSorted()).toEqual(
		['areas', 'landmarks', 'neighbourhoods', 'places', 'streets', 'trees'].map((name) =>
			expect.stringMatching(new RegExp(`^/_app/immutable/assets/${name}\\.[\\w-]{8}\\.json$`, 'u'))
		)
	);
});

test('the map library is asked for before the map is on the page', async ({ page }) => {
	await page.goto('/');
	await expect(page.locator('.map')).toHaveAttribute('aria-busy', 'false', { timeout: 15_000 });
	const asked = await page.evaluate(() => {
		const files = performance
			.getEntriesByType('resource')
			.filter((entry) => entry instanceof PerformanceResourceTiming);
		const library = files.find(
			({ name, decodedBodySize }) => name.includes('/chunks/') && decodedBodySize > 500_000
		);
		const worker = files.find(({ name }) => name.includes('/workers/'));
		return { library: library?.startTime ?? Infinity, worker: worker?.startTime ?? 0 };
	});
	expect(asked.library).toBeLessThan(asked.worker);
});

test('the landmark drawings are on the map when it loads, and the neighbourhood files are asked for before its style is ready', async ({
	page
}) => {
	await page.addInitScript(() => {
		Object.defineProperty(HTMLElement.prototype, 'map', {
			configurable: true,
			get: () => null,
			set(this: HTMLElement, map: Map) {
				Object.defineProperty(this, 'map', { value: map });
				map.once('load', () => {
					performance.mark('map load', { detail: map.hasImage('mark-point-ink') });
				});
				map.once('style.load', () => performance.mark('style ready'));
			}
		});
	});
	await page.goto('/');
	await expect(page.locator('.map')).toHaveAttribute('aria-busy', 'false', { timeout: 15_000 });
	await areasReady(page);
	const seen = await page.evaluate(() => {
		const load = performance.getEntriesByName('map load')[0];
		const files = performance.getEntriesByType('resource');
		const asked = (file: string) =>
			files.find(({ name }) => name.includes(file))?.startTime ?? Infinity;
		return {
			drawings: load instanceof PerformanceMark && load.detail,
			neighbourhoods: Math.max(asked('/areas.'), asked('/trees.')),
			style: performance.getEntriesByName('style ready')[0]?.startTime ?? 0
		};
	});
	expect(seen.drawings).toBe(true);
	expect(seen.neighbourhoods).toBeLessThan(seen.style);
});
