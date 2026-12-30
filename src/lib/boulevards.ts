import type { Street } from './streets';

export const boulevards = [8, 197, 204, 266, 337, 350, 513, 640, 729, 3001, 3558];

type Point = [number, number];

const metresPerDegree = 111_195;
const shrink = Math.cos((32.08 * Math.PI) / 180);
const metresPerPixel = (zoom: number) => (metresPerDegree * 360 * shrink) / (512 * 2 ** zoom);

const toMetres = ([lng, lat]: Point): Point => [
	lng * metresPerDegree * shrink,
	lat * metresPerDegree
];
const toDegrees = ([x, y]: Point): Point => [x / metresPerDegree / shrink, y / metresPerDegree];

const segments = (line: Point[]) =>
	line.slice(1).map((to, index): [Point, Point] => [line[index] ?? to, to]);

const distance = ([x, y]: Point, [[fromX, fromY], [toX, toY]]: [Point, Point]) => {
	const [east, north] = [toX - fromX, toY - fromY];
	const along = ((x - fromX) * east + (y - fromY) * north) / (east ** 2 + north ** 2 || 1);
	const share = Math.min(1, Math.max(0, along));
	return Math.hypot(x - fromX - share * east, y - fromY - share * north);
};

const seeded = (seed: number) => {
	let state = seed;
	return () => {
		state = (state * 48_271) % 2_147_483_647;
		return state / 2_147_483_647;
	};
};

const near = 60;

const rows = [13, 14, 15, 16].flatMap((zoom) => [-1, 1].map((side) => [zoom, side] as const));

const treesOn = (street: Street, all: Street[]) => {
	const own = street.lines.flatMap((line) => segments(line.map((point) => toMetres(point))));
	const xs = own.flat().map(([x]) => x);
	const ys = own.flat().map(([, y]) => y);
	const [west, east] = [Math.min(...xs) - near, Math.max(...xs) + near];
	const [south, north] = [Math.min(...ys) - near, Math.max(...ys) + near];
	const others = all
		.filter(({ code }) => code !== street.code)
		.flatMap(({ lines }) => lines.flatMap((line) => segments(line.map((point) => toMetres(point)))))
		.filter(
			([[x, y], [toX, toY]]) =>
				Math.max(x, toX) > west &&
				Math.min(x, toX) < east &&
				Math.max(y, toY) > south &&
				Math.min(y, toY) < north
		);
	const random = seeded(street.code);
	const trees: { at: Point; size: number; zoom: number }[] = [];
	for (const [zoom, side] of rows) {
		const pixel = metresPerPixel(zoom);
		const beside = 4 + (zoom - 13) * 0.8;
		let since = 4 * random();
		let wanted = 5;
		for (const [from, to] of own) {
			const length = Math.hypot(to[0] - from[0], to[1] - from[1]) / pixel;
			for (let along = 0; along < length; along += 1) {
				since += Math.min(1, length - along);
				if (since < wanted) continue;
				const share = along / length;
				const away = ((beside + 1.6 * (random() - 0.5)) * side) / length;
				const at: Point = [
					from[0] + (to[0] - from[0]) * share - (to[1] - from[1]) * away,
					from[1] + (to[1] - from[1]) * share + (to[0] - from[0]) * away
				];
				if (others.some((other) => distance(at, other) < (beside - 0.8) * pixel)) continue;
				trees.push({ at: toDegrees(at), size: 0.8 + 0.4 * random(), zoom });
				since = 0;
				wanted = 6 + 5 * random();
			}
		}
	}
	return trees;
};

export const trees = (named: Street[], all: Street[]) => ({
	type: 'FeatureCollection' as const,
	features: named
		.filter(({ code }) => boulevards.includes(code))
		.flatMap((street) =>
			treesOn(street, all).map(({ at, size, zoom }) => ({
				type: 'Feature' as const,
				id: street.code,
				properties: { size, zoom },
				geometry: { type: 'Point' as const, coordinates: at }
			}))
		)
});
