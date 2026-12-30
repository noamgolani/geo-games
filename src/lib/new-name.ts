import type { Street } from './streets';

type Point = [number, number];

const kmPerDegree = 111.32;

export const km = (line: [number, number][]) =>
	line.slice(1).reduce((total, [lng, lat], index) => {
		const [fromLng, fromLat] = line[index] ?? [lng, lat];
		const across = (lng - fromLng) * Math.cos((lat * Math.PI) / 180);
		return total + Math.hypot(across, lat - fromLat) * kmPerDegree;
	}, 0);

const kmPerPixel = (zoom: number, latitude: number) =>
	(360 * kmPerDegree * Math.cos((latitude * Math.PI) / 180)) / (512 * 2 ** zoom);

const heading = ([lng, lat]: Point, [toLng, toLat]: Point) =>
	Math.atan2(toLat - lat, (toLng - lng) * Math.cos((lat * Math.PI) / 180));

const turn = (before: Point, corner: Point, after: Point) => {
	const change = Math.abs(heading(before, corner) - heading(corner, after));
	return Math.min(change, 2 * Math.PI - change);
};

const sharpest = Math.PI / 5;

const runsBetweenCorners = (piece: Point[], near: number) => {
	const points: Point[] = [];
	for (const point of piece) {
		const last = points.at(-1);
		if (!last || km([last, point]) > near / 8) points.push(point);
	}
	const runs: Point[][] = [];
	let run: Point[] = [];
	let turns: { from: number; angle: number }[] = [];
	let walked = 0;
	for (const [index, point] of points.entries()) {
		run.push(point);
		const [before, after] = [points[index - 1], points[index + 1]];
		if (!before || !after) continue;
		const here = walked + km([before, point]);
		walked = here;
		turns = turns.filter(({ from }) => here - from <= near);
		turns.push({ from: here, angle: turn(before, point, after) });
		if (turns.reduce((sum, { angle }) => sum + angle, 0) <= sharpest) continue;
		runs.push(run);
		run = [point];
		turns = [];
	}
	return [...runs, run];
};

const halfway = (run: Point[]): Point => {
	let left = km(run) / 2;
	for (const [index, from] of run.entries()) {
		const to = run[index + 1] ?? from;
		const step = km([from, to]);
		if (step > left)
			return [
				from[0] + ((to[0] - from[0]) * left) / step,
				from[1] + ((to[1] - from[1]) * left) / step
			];
		left -= step;
	}
	return run.at(-1) ?? [0, 0];
};

const letter = 0.6;

export const newName = ({ code, he, lines: pieces }: Street, zoom: number) => {
	const size = 14 * kmPerPixel(Math.floor(zoom), pieces[0]?.[0]?.[1] ?? 0);
	const run = pieces
		.flatMap((piece) => runsBetweenCorners(piece, letter * size))
		.reduce((best, other) => (km(other) > km(best) ? other : best), []);
	const fits = km(run) > (he.length * letter + 1) * size;
	const [from = [0, 0], to = from] = [run[0], run.at(-1)];
	const flat = Math.abs(Math.sin(heading(from, to))) < Math.SQRT1_2;
	return {
		type: 'Feature' as const,
		id: code,
		properties: fits ? { he, fresh: true } : { he, fresh: true, anchor: flat ? 'top' : 'left' },
		geometry: fits
			? { type: 'LineString' as const, coordinates: run }
			: { type: 'Point' as const, coordinates: halfway(run) }
	};
};
