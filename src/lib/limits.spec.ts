import { expect, test } from 'vitest';
import { limits, type Box } from './limits';

const telAviv: Box = [34.742_79, 32.029_33, 34.848_47, 32.144_52];
const kmPerDegree = 111.32;
const cosine = Math.cos((32.087 * Math.PI) / 180);

const y = (lat: number) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));

const pixels = (box: Box, zoom: number) => {
	const world = 512 * 2 ** zoom;
	return {
		width: ((box[2] - box[0]) / 360) * world,
		height: ((y(box[3]) - y(box[1])) / (2 * Math.PI)) * world
	};
};

const limitsFor = (width: number, height: number) => {
	const view = limits(telAviv, 3, 24, width, height);
	if (!view) throw new Error(`no limits for ${width}x${height}`);
	return view;
};

const screens = [
	['phone portrait', 412, 560],
	['phone landscape', 915, 220],
	['wide window', 1600, 760]
] as const;

test.each(screens)(
	'in a %s the minimum zoom fits the whole city with 24 px to spare',
	(_, width, height) => {
		const view = limitsFor(width, height);
		const city = pixels(telAviv, view.minZoom);
		expect(city.width).toBeLessThanOrEqual(width - 48 + 1e-6);
		expect(city.height).toBeLessThanOrEqual(height - 48 + 1e-6);
		expect(Math.max(city.width - width, city.height - height)).toBeCloseTo(-48, 6);
	}
);

test.each(screens)(
	'in a %s the pan bounds are the city plus 3 km, widened to the screen at the minimum zoom, with the city in the middle',
	(_, width, height) => {
		const view = limitsFor(width, height);
		const zoom = view.minZoom;
		const [west, south, east, north] = view.maxBounds;
		const lngMargin = 3 / (kmPerDegree * cosine);
		const latMargin = 3 / kmPerDegree;
		const withMargin = pixels(
			[
				telAviv[0] - lngMargin,
				telAviv[1] - latMargin,
				telAviv[2] + lngMargin,
				telAviv[3] + latMargin
			],
			zoom
		);
		const bounds = pixels([west, south, east, north], zoom);
		expect(bounds.width).toBeCloseTo(Math.max(width, withMargin.width), 0);
		expect(bounds.height).toBeCloseTo(Math.max(height, withMargin.height), 0);
		expect(telAviv[0] - west).toBeCloseTo(east - telAviv[2], 9);
		expect(telAviv[1] - south).toBeCloseTo(north - telAviv[3], 3);
	}
);

test('a map too small for the padding still fits the whole city, with a quarter of its height to spare', () => {
	const view = limitsFor(915, 25);
	const city = pixels(telAviv, view.minZoom);
	expect(city.height).toBeCloseTo(12.5, 6);
});

test('a map with no size sets no limits', () => {
	expect(limits(telAviv, 3, 24, 915, 0)).toBeUndefined();
});
