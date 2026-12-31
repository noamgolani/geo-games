import { expect, type Page } from '@playwright/test';
import type { GeoJSONSource, Map } from 'maplibre-gl';

export type Box = number[];

export const camera = (page: Page) =>
	page.locator('.map').evaluate((element) => {
		const { map } = element as HTMLElement & { map: Map };
		return {
			zoom: map.getZoom(),
			minZoom: map.getMinZoom(),
			maxZoom: map.getMaxZoom(),
			view: map.getBounds().toArray().flat(),
			limit: map.getMaxBounds()?.toArray().flat() ?? []
		};
	});

export const topOnMap = (page: Page, latitude: number) =>
	page.locator('.map').evaluate((element, north) => {
		const { map } = element as HTMLElement & { map: Map };
		return map.project([map.getCenter().lng, north]).y;
	}, latitude);

export const beachLabels = (page: Page) =>
	page.locator('.map').evaluate((element) => {
		const { map } = element as HTMLElement & { map: Map };
		return map
			.queryRenderedFeatures({ layers: ['beach-labels'] })
			.map(({ properties }) => String(properties.beach));
	});

export const streetLabels = (page: Page) =>
	page.locator('.map').evaluate((element) => {
		const { map } = element as HTMLElement & { map: Map };
		return map
			.queryRenderedFeatures({ layers: ['labels'] })
			.map(({ properties }) => String(properties.he));
	});

export const landmarkLabels = (page: Page) =>
	page.locator('.map').evaluate((element) => {
		const { map } = element as HTMLElement & { map: Map };
		return map
			.queryRenderedFeatures({ layers: ['mark-labels'] })
			.map(({ properties }) => String(properties.label));
	});

export const hiddenNames = (page: Page) =>
	page.locator('.map').evaluate((element) => {
		const { map } = element as HTMLElement & { map: Map };
		return JSON.stringify(map.getPaintProperty('mark-labels', 'text-opacity') ?? '');
	});

export const landmarkNames = (page: Page) =>
	page.locator('.map').evaluate(async (element) => {
		const { map } = element as HTMLElement & { map: Map };
		const data = await map.getSource<GeoJSONSource>('marks')?.getData();
		const { features } = data as { features: { properties: { label?: string } }[] };
		return features.map(({ properties }) => properties.label);
	});

export const stampsOn = (page: Page) =>
	page.locator('.map').evaluate((element) => {
		const { map } = element as HTMLElement & { map: Map };
		if (!map.getLayer('stamps')) return [];
		return map
			.queryRenderedFeatures({ layers: ['stamps'] })
			.map(({ properties }) => String(properties.name));
	});

export const areasReady = (page: Page) =>
	expect
		.poll(() =>
			page.locator('.map').evaluate((element) => {
				const { map } = element as HTMLElement & { map: Map };
				return Boolean(map.getLayer('stamps')) && map.isSourceLoaded('areas');
			})
		)
		.toBe(true);

export const awake = (page: Page, codes: number[]) =>
	page.locator('.map').evaluate((element, ids) => {
		const { map } = element as HTMLElement & { map: Map };
		return ids.filter((id) => map.getFeatureState({ source: 'areas', id })['awake'] === true);
	}, codes);

export const lookAt = (page: Page, box: [number, number, number, number]) =>
	page.locator('.map').evaluate((element, bounds) => {
		const { map } = element as HTMLElement & { map: Map };
		map.fitBounds(bounds, { animate: false });
	}, box);

export const centreOn = (page: Page, center: [number, number], zoom: number) =>
	page.locator('.map').evaluate(
		(element, to) => {
			const { map } = element as HTMLElement & { map: Map };
			map.jumpTo(to);
		},
		{ center, zoom }
	);

export const settled = async (page: Page) => {
	await expect(async () => {
		const before = await camera(page);
		await page.waitForTimeout(300);
		expect(await camera(page)).toEqual(before);
	}).toPass();
	return camera(page);
};

export const redrawn = (page: Page) =>
	page.locator('.map').evaluate(async (element) => {
		const { map } = element as HTMLElement & { map: Map };
		map.triggerRepaint();
		await map.once('idle');
		map.triggerRepaint();
		await map.once('idle');
	});

const mapBox = async (page: Page) => {
	const box = await page.locator('.map').boundingBox();
	if (!box) throw new Error('the map is not on the page');
	return {
		x: box.x + box.width / 2,
		y: box.y + box.height / 2,
		width: box.width,
		height: box.height
	};
};

export const zoomAllTheWay = async (page: Page, direction: 'in' | 'out') => {
	const { x, y } = await mapBox(page);
	await page.mouse.move(x, y);
	await expect(async () => {
		await page.mouse.wheel(0, direction === 'out' ? 1000 : -1000);
		const now = await camera(page);
		expect(now.zoom).toBeCloseTo(direction === 'out' ? now.minZoom : now.maxZoom, 3);
	}).toPass({ intervals: [100] });
	return settled(page);
};

export const dragBy = async (page: Page, share: number) => {
	const { x, y, width, height } = await mapBox(page);
	await page.mouse.move(x, y);
	await page.mouse.down();
	await page.mouse.move(x + width * share, y + height * share, { steps: 12 });
	await page.mouse.up();
	return settled(page);
};

export const expectInside = (inner: Box, outer: Box) => {
	expect(inner[0]).toBeGreaterThanOrEqual(outer[0] - 1e-9);
	expect(inner[1]).toBeGreaterThanOrEqual(outer[1] - 1e-9);
	expect(inner[2]).toBeLessThanOrEqual(outer[2] + 1e-9);
	expect(inner[3]).toBeLessThanOrEqual(outer[3] + 1e-9);
};
