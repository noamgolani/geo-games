import type { LngLatLike, Map } from 'maplibre-gl';
import type { Landmark } from './places';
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

const between = ([lng, lat]: Point, [toLng, toLat]: Point, share: number): Point => [
	lng + (toLng - lng) * share,
	lat + (toLat - lat) * share
];

const halfway = (run: Point[]): Point => {
	let left = km(run) / 2;
	for (const [index, from] of run.entries()) {
		const to = run[index + 1] ?? from;
		const step = km([from, to]);
		if (step > left) return between(from, to, left / step);
		left -= step;
	}
	return run.at(-1) ?? [0, 0];
};

const clearStretches = (piece: Point[], step: number, clear: (place: Point) => boolean) => {
	const stretches: Point[][] = [[]];
	for (const [index, from] of piece.entries()) {
		const to = piece[index + 1] ?? from;
		const steps = Math.ceil(km([from, to]) / step) || 1;
		for (let count = 0; count < steps; count += 1) {
			const place = between(from, to, count / steps);
			if (clear(place)) stretches.at(-1)?.push(place);
			else stretches.push([]);
		}
	}
	return stretches.filter((stretch) => stretch.length > 1);
};

const letterSize = (zoom: number) => Math.min(14, Math.max(11, zoom - 1));

const away = (
	[x, y]: readonly [number, number],
	{ left, right, top, bottom }: Pick<DOMRect, 'left' | 'right' | 'top' | 'bottom'>
) => Math.hypot(Math.max(left - x, 0, x - right), Math.max(top - y, 0, y - bottom));

export const clearAt = (target: Map, center: LngLatLike, zoom: number, landmarks: Landmark[]) => {
	const view = target.getContainer().getBoundingClientRect();
	const near = 2.5 * letterSize(zoom);
	const [middle, scale] = [target.project(center), 2 ** (zoom - target.getZoom())];
	const onScreen = (place: Point) => {
		const { x, y } = target.project(place);
		return [
			(x - middle.x) * scale + (view.left + view.right) / 2,
			(y - middle.y) * scale + (view.top + view.bottom) / 2
		] as const;
	};
	const covers = [
		...landmarks.map(({ lon, lat }) => {
			const [x, y] = onScreen([lon, lat]);
			return { left: x, right: x, top: y, bottom: y };
		}),
		...[...document.querySelectorAll('.note, .here')].map((cover) => cover.getBoundingClientRect())
	];
	return (place: Point) => {
		const spot = onScreen(place);
		return away(spot, view) === 0 && covers.every((cover) => away(spot, cover) > near);
	};
};

const letter = 0.5;

export const newName = (
	{ code, he, lines }: Street,
	zoom: number,
	clear: (place: Point) => boolean = () => true
) => {
	const size = letterSize(zoom) * kmPerPixel(zoom, lines[0]?.[0]?.[1] ?? 0);
	const stretches = lines.flatMap((piece) => clearStretches(piece, size, clear));
	const run = (stretches.length > 0 ? stretches : lines)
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
