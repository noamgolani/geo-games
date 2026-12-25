import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { coastline, land, type Landmark, marks, type PlaceFile, shores } from './places';
import type { StreetFile } from './streets';

const landmarks: Landmark[] = JSON.parse(
	readFileSync(new URL('../../static/landmarks.json', import.meta.url), 'utf8')
);
const streets: StreetFile = JSON.parse(
	readFileSync(new URL('../../static/streets.json', import.meta.url), 'utf8')
);

test('the coastline is the sea outline without the straight edges of the clip box', () => {
	const sea: [number, number][] = [
		[0, 0],
		[3, 0],
		[4, 1],
		[3.5, 2],
		[4, 3],
		[0, 3],
		[0, 0]
	];
	expect(coastline(sea)).toEqual([
		[4, 1],
		[3.5, 2]
	]);
});

test('the coast runs on past the clip box along its own direction, with the sea as a hole in the land', () => {
	const shore = land([
		[1, 0],
		[1, 1],
		[1, 2]
	]);
	expect(shore.coast).toEqual([
		[1, -0.2],
		[1, 0],
		[1, 1],
		[1, 2],
		[1, 2.2]
	]);
	expect(shore.land.coordinates).toHaveLength(2);
});

test('with no coast the land is plain paper everywhere', () => {
	expect(land([]).land.coordinates).toHaveLength(1);
});

test('the coast line breaks at the mouth of the Yarkon, and one more piece of water closes the gap to the sea', () => {
	const places: PlaceFile = JSON.parse(
		readFileSync(new URL('../../static/places.json', import.meta.url), 'utf8')
	);
	const { coast, rivers } = shores(places);
	expect(coast.map((line) => line.length > 1)).toEqual([true, true]);
	const south: [number, number] = [34.77677, 32.10209];
	const north: [number, number] = [34.77739, 32.10248];
	expect([coast[0]?.at(-1), coast[1]?.[0]]).toEqual([south, north]);
	expect(rivers).toHaveLength(5);
	expect(rivers[4]?.[0]).toHaveLength(5);
	expect(rivers[4]?.[0]?.[0]).toEqual([34.77682, 32.10206]);
	expect(rivers[4]?.[0]?.[3]).toEqual([34.77743, 32.10245]);
});

test('the parks come out as polygons, and as none while the file has no park', () => {
	const lawn: [number, number][][][] = [
		[
			[
				[34.79, 32.1],
				[34.8, 32.1],
				[34.8, 32.11],
				[34.79, 32.1]
			]
		]
	];
	const file: PlaceFile = {
		type: 'FeatureCollection',
		features: [
			{
				type: 'Feature',
				properties: { kind: 'park' },
				geometry: { type: 'MultiPolygon', coordinates: lawn }
			}
		]
	};
	expect(shores(file).parks).toEqual(lawn);
	expect(shores({ ...file, features: [] }).parks).toEqual([]);
});

test('a mark turns to ink once a street within 300 m is named', () => {
	const bloomfield = landmarks.filter((landmark) => landmark.id === 'bloomfield');
	expect(marks(bloomfield, new Set(), false).map((mark) => mark.properties.known)).toEqual([false]);
	const near = new Set(bloomfield.flatMap((landmark) => landmark.near.slice(0, 1)));
	expect(marks(bloomfield, near, false).map((mark) => mark.properties.known)).toEqual([true]);
});

test('Hostages Square is always a plain ink mark with its name', () => {
	const square = marks(
		landmarks.filter((landmark) => landmark.respectful),
		new Set(),
		false
	);
	expect(square).toHaveLength(1);
	expect(square[0]?.properties).toEqual({
		known: true,
		label: 'כיכר החטופים',
		first: true,
		crowded: false,
		drawing: 'point'
	});
});

test('a gated label waits until its square is named', () => {
	const medina = landmarks.filter((landmark) => landmark.id === 'kikar-hamedina');
	expect(marks(medina, new Set(), false).map((mark) => mark.properties.label)).toEqual(['']);
	const gate = new Set(medina.flatMap((landmark) => landmark.labelGate));
	expect(marks(medina, gate, false).map((mark) => mark.properties.label)).toEqual(['כיכר המדינה']);
});

test('no label shown before any guess contains a street name, except the word מגדל', () => {
	const names = [...new Set(streets.streets.map((street) => street.he))];
	const shown = marks(landmarks, new Set(), false).map((mark) => mark.properties.label);
	const shared = shown.flatMap((label) =>
		names.filter((name) => ` ${label} `.includes(` ${name} `)).map((name) => `${label}: ${name}`)
	);
	expect(shared).toEqual(['מגדל השעון: מגדל', 'מגדל שלום: מגדל']);
});

test('no English label shown before any guess contains a street name in English', () => {
	const names = [...new Set(streets.streets.flatMap((street) => street.en))];
	const shown = marks(landmarks, new Set(), true).map((mark) => mark.properties.label);
	const shared = shown.flatMap((label) =>
		names.filter((name) => ` ${label} `.includes(` ${name} `)).map((name) => `${label}: ${name}`)
	);
	expect(shared).toEqual([]);
});

test('the English label of the clock tower no longer names Jaffa', () => {
	const tower = marks(
		landmarks.filter((landmark) => landmark.id === 'jaffa-clock-tower'),
		new Set(),
		true
	);
	expect(tower.map((mark) => mark.properties.label)).toEqual(['Clock tower']);
});

test('after the reveal every label shows, gated ones included', () => {
	const medina = landmarks.filter((landmark) => landmark.id === 'kikar-hamedina');
	expect(marks(medina, new Set(), false, true).map((mark) => mark.properties.label)).toEqual([
		'כיכר המדינה'
	]);
});

test('only the spoon, 114 m from the hanging orange tree, holds its label back', () => {
	const crowded = marks(landmarks, new Set(), false)
		.map((mark, index) => [landmarks[index]?.id, mark.properties.crowded])
		.filter(([, close]) => close === true)
		.map(([id]) => id);
	expect(crowded).toEqual(['uri-geller-spoon']);
});

test('every landmark but Hostages Square, Kikar HaMedina and Atarim has its own drawn mark', () => {
	const plain = marks(landmarks, new Set(), false)
		.map((mark, index) => [landmarks[index]?.id, mark.properties.drawing])
		.filter(([, drawing]) => drawing === 'point')
		.map(([id]) => id);
	expect(plain.toSorted()).toEqual(['atarim-square', 'hostages-square', 'kikar-hamedina']);
});
