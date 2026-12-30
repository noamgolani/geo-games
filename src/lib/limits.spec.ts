import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { bounds as boxAround, inset, limits, type Box } from './limits';
import { unpackPlaces } from './places';
import { outlines, sandsIn } from './sand';
import { unpack } from './streets';

const telAviv: Box = [34.742_79, 32.029_33, 34.848_47, 32.144_52];

const y = (lat: number) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));

const pixels = (box: Box, zoom: number) => {
	const world = 512 * 2 ** zoom;
	return {
		width: ((box[2] - box[0]) / 360) * world,
		height: ((y(box[3]) - y(box[1])) / (2 * Math.PI)) * world
	};
};

const limitsFor = (width: number, height: number) => {
	const view = limits(telAviv, 24, width, height);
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
	'in a %s the pan bounds are the opening view, so at the minimum zoom the map cannot pan',
	(_, width, height) => {
		const view = limitsFor(width, height);
		const bounds = pixels(view.maxBounds, view.minZoom);
		expect(bounds.width).toBeCloseTo(width, 6);
		expect(bounds.height).toBeCloseTo(height, 6);
	}
);

test.each(screens)('in a %s the city is in the middle of the pan bounds', (_, width, height) => {
	const [west, south, east, north] = limitsFor(width, height).maxBounds;
	expect(telAviv[0] - west).toBeCloseTo(east - telAviv[2], 9);
	expect(y(telAviv[1]) - y(south)).toBeCloseTo(y(north) - y(telAviv[3]), 9);
});

test('a map too small for the padding still fits the whole city, with a quarter of its height to spare', () => {
	const view = limitsFor(915, 25);
	expect(pixels(telAviv, view.minZoom).height).toBeCloseTo(12.5, 6);
});

test('a map with no size sets no limits', () => {
	expect(limits(telAviv, 24, 915, 0)).toBeUndefined();
});

test('the map goes to a named beach, or to a street and its beach together', () => {
	const places = unpackPlaces(JSON.parse(readFileSync('static/places.json', 'utf8')));
	const { streets } = unpack(JSON.parse(readFileSync('static/streets.json', 'utf8')));
	const beach = outlines(sandsIn(places).filter(({ properties }) => properties.en === 'Frishman'));
	const street = streets.filter(({ he }) => he === 'פרישמן').flatMap(({ lines }) => lines);
	expect(boxAround(beach)).toEqual([34.7658, 32.078_92, 34.767_53, 32.081_48]);
	expect(boxAround([...street, ...beach])).toEqual([34.7658, 32.078_92, 34.779_97, 32.081_48]);
});

test('the edge kept clear shrinks on a small map, so a street always has room', () => {
	expect(inset(48, { clientWidth: 412, clientHeight: 560 })).toBe(48);
	expect(inset(48, { clientWidth: 360, clientHeight: 96 })).toBe(24);
	expect(inset(48, { clientWidth: 360, clientHeight: 40 })).toBe(10);
});
