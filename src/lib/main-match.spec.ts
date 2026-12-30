import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { mainMatch } from './main-match';
import { unpackPlaces } from './places';
import { outlines, sandsIn } from './sand';
import { unpack } from './streets';

const places = unpackPlaces(JSON.parse(readFileSync('static/places.json', 'utf8')));
const { streets: city } = unpack(JSON.parse(readFileSync('static/streets.json', 'utf8')));

const streets = (...names: string[]) => city.filter(({ he }) => names.includes(he));
const beach = (name: string) => sandsIn(places).filter(({ properties }) => properties.he === name);

const [longGordon, farGordon] = [streets('גורדון יהודה ליב'), streets('גורדון אורי')];
const linesOf = (found: typeof city) => found.flatMap(({ lines }) => lines);

test('when matches are far apart the map goes to the longest street and what lies near it', () => {
	const gordonBeach = beach('גורדון');
	expect(gordonBeach).toHaveLength(1);
	expect(mainMatch([...farGordon, ...longGordon], gordonBeach)).toEqual([
		...linesOf(longGordon),
		...outlines(gordonBeach)
	]);
	expect(mainMatch(streets('תל ברוך'), beach('תל ברוך'))).toEqual(linesOf(streets('תל ברוך')));
	expect(mainMatch([], [])).toEqual([]);
});

test('a match no farther away than the main street is long stays in view', () => {
	const jerusalemBeach = beach('ירושלים');
	expect(jerusalemBeach).toHaveLength(1);
	expect(mainMatch(streets('ירושלים'), jerusalemBeach)).toEqual([
		...linesOf(streets('ירושלים')),
		...outlines(jerusalemBeach)
	]);
});

test('a match just named comes before a longer street named earlier', () => {
	const added = { streets: farGordon.map(({ code }) => code), beaches: [] };
	expect(mainMatch([...longGordon, ...farGordon], [], added)).toEqual(linesOf(farGordon));
	const sand = beach('תל ברוך');
	expect(sand).toHaveLength(1);
	expect(
		mainMatch(streets('תל ברוך'), sand, { streets: [], beaches: sand.map(({ id }) => id) })
	).toEqual(outlines(sand));
});
