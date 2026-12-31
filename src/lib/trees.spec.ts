import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { unpackTrees } from './places';
import { type Street, unpack } from './streets';
import { treesOn } from './trees';

const read = (name: string) =>
	JSON.parse(readFileSync(new URL(`../../static/${name}`, import.meta.url), 'utf8'));
const { streets } = unpack(read('streets.json'));
const gaps = unpackTrees(read('trees.json'));

type Point = [number, number];

const flat = ([lng, lat]: Point): Point => [lng * 0.8473, lat];

const piecesOf = ({ lines }: Street) =>
	lines.flatMap((line) =>
		line.slice(1).map((to, index): [Point, Point] => [flat(line[index] ?? to), flat(to)])
	);

const distance = ([x, y]: Point, [[fromX, fromY], [toX, toY]]: [Point, Point]) => {
	const [east, north] = [toX - fromX, toY - fromY];
	const along = ((x - fromX) * east + (y - fromY) * north) / (east ** 2 + north ** 2 || 1);
	const share = Math.min(1, Math.max(0, along));
	return Math.hypot(x - fromX - share * east, y - fromY - share * north);
};

const besides = (street: Street) => {
	const points = piecesOf(street).flat();
	const [xs, ys] = [points.map(([x]) => x), points.map(([, y]) => y)];
	const [west, east] = [Math.min(...xs) - 0.001, Math.max(...xs) + 0.001];
	const [south, north] = [Math.min(...ys) - 0.001, Math.max(...ys) + 0.001];
	return streets
		.filter(({ code }) => code !== street.code)
		.flatMap((other) => piecesOf(other))
		.filter(
			([[x, y], [toX, toY]]) =>
				Math.max(x, toX) > west &&
				Math.min(x, toX) < east &&
				Math.max(y, toY) > south &&
				Math.min(y, toY) < north
		);
};

const boulevards = streets.filter(({ code }) => gaps[code]);

test('only a listed boulevard gets trees, and the same ones every time', () => {
	expect(boulevards).toHaveLength(11);
	const planted = streets.filter((street) => treesOn(street, gaps).length > 0);
	expect(planted).toEqual(boulevards);
	for (const street of boulevards) expect(treesOn(street, gaps)).toEqual(treesOn(street, gaps));
});

test('every tree stands 3 to 8 px from its boulevard and at least 2.9 px from any other street', () => {
	for (const street of boulevards) {
		const own = piecesOf(street);
		const others = besides(street);
		for (const { properties, geometry } of treesOn(street, gaps)) {
			const pixel = 0.59576 / 2 ** properties.zoom;
			const spots = geometry.coordinates.map((spot) => flat(spot));
			const nearest = (pieces: [Point, Point][]) =>
				spots.map((spot) => Math.min(...pieces.map((piece) => distance(spot, piece))) / pixel);
			expect(Math.min(...nearest(own), 3)).toBe(3);
			expect(Math.max(...nearest(own), 8)).toBe(8);
			expect(Math.min(...nearest(others), 2.9)).toBe(2.9);
		}
	}
});

test('Rothschild has trees on both sides, in three sizes, at every zoom from 13 to 16', () => {
	const rothschild = boulevards.filter(({ code }) => code === 8);
	const trees = rothschild.flatMap((street) => treesOn(street, gaps));
	expect(trees.map(({ id, properties }) => [id, properties.zoom])).toEqual(
		[13, 14, 15, 16].flatMap((zoom) => [0, 1, 2].map(() => [8, zoom]))
	);
	const counts = trees.map(({ geometry }) => geometry.coordinates.length);
	expect(Math.min(...counts)).toBeGreaterThan(0);
	expect(new Set(trees.map(({ properties }) => properties.radius)).size).toBe(12);
});
