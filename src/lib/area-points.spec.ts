import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { areaPoints } from './area-points';
import { bounds } from './limits';
import { unpackAreas } from './places';
import type { NeighbourhoodFile } from './sets';

const read = (name: string) =>
	JSON.parse(readFileSync(new URL(`../../static/${name}`, import.meta.url), 'utf8'));
const areas = unpackAreas(read('areas.json'));
const places: NeighbourhoodFile = read('neighbourhoods.json');

const small = {
	codes: [7, 8, 9],
	edges: [[[1, 1]], [[2, 2]], [[3, 3]], [[4, 4]]] satisfies [number, number][][],
	areas: [[[0, ~1]], [[1], [2]], [[3]]],
	parks: [],
	beaches: [
		[1, 7],
		[2, 7],
		[3, 9]
	] satisfies [number, number][]
};
const label: [number, number] = [5, 5];

test('a neighbourhood gives the points of its own rings, whichever way an edge runs', () => {
	expect(areaPoints(small, { code: 7, label })).toEqual([
		[1, 1],
		[2, 2]
	]);
	expect(areaPoints(small, { code: 8, label })).toEqual([
		[2, 2],
		[3, 3]
	]);
});

test('no neighbourhood means the shore: every area that holds a beach', () => {
	expect(areaPoints(small)).toEqual([
		[1, 1],
		[2, 2],
		[4, 4]
	]);
});

test('without the areas file the label stands in, and the shore stays put', () => {
	expect(areaPoints(undefined, { code: 7, label })).toEqual([label]);
	expect(areaPoints()).toEqual([]);
});

test('every real neighbourhood has an area around its label', () => {
	for (const [index, code] of places.codes.entries()) {
		const at = places.label.slice(index, index + 1);
		const points = areaPoints(areas, { code, label });
		expect(points).not.toEqual([label]);
		expect(bounds([points, at])).toEqual(bounds([points]));
	}
});
