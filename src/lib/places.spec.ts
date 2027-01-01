import { readFileSync } from 'node:fs';
import { expect, test, vi } from 'vitest';
import {
	coastline,
	land,
	type Landmark,
	marks,
	type PlaceFile,
	shores,
	unpackPlaces,
	fetchAreas,
	fetchPlaces,
	fetchStreets,
	inTime
} from './places';
import { unpack } from './streets';

const landmarks: Landmark[] = JSON.parse(
	readFileSync(new URL('../../static/landmarks.json', import.meta.url), 'utf8')
);
const streets = unpack(
	JSON.parse(readFileSync(new URL('../../static/streets.json', import.meta.url), 'utf8'))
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
	const places = unpackPlaces(
		JSON.parse(readFileSync(new URL('../../static/places.json', import.meta.url), 'utf8'))
	);
	const { coast, rivers } = shores(places);
	expect(coast.map((line) => line.length > 1)).toEqual([true, true]);
	const south: [number, number] = [34.77677, 32.10209];
	const north: [number, number] = [34.77739, 32.10248];
	expect([coast[0]?.at(-1), coast[1]?.[0]]).toEqual([south, north]);
	expect(rivers).toHaveLength(4);
	expect(rivers[3]?.[0]).toHaveLength(5);
	expect(rivers[3]?.[0]?.[0]).toEqual([34.77682, 32.10206]);
	expect(rivers[3]?.[0]?.[3]).toEqual([34.77741, 32.10241]);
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
		],
		joints: []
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
		drawing: 'point'
	});
});

test('a gated label waits until its square is named', () => {
	const medina = landmarks.filter((landmark) => landmark.id === 'kikar-hamedina');
	expect(marks(medina, new Set(), false).map((mark) => mark.properties.label)).toEqual(['']);
	const gate = new Set(medina.flatMap((landmark) => landmark.labelGate));
	expect(marks(medina, gate, false).map((mark) => mark.properties.label)).toEqual(['כיכר המדינה']);
});

test('a landmark keeps its mark and drops its text while the neighbourhood of the same name is awake', () => {
	const pairs = landmarks.filter(({ area }) => area !== undefined);
	expect(pairs.map(({ id, area }) => [id, area])).toEqual([
		['kikar-hamedina', 34],
		['tel-aviv-university', 11]
	]);
	const gates = new Set(pairs.flatMap(({ labelGate }) => labelGate));
	const labels = (code: number) =>
		marks(landmarks, gates, true, [{ code }])
			.map(({ properties }) => properties.label)
			.filter((label) => ['Kikar HaMedina', 'Tel Aviv University'].includes(label));
	expect(labels(34)).toEqual(['Tel Aviv University']);
	expect(labels(11)).toEqual(['Kikar HaMedina']);
	expect(marks(landmarks, gates, true, [{ code: 11 }])).toHaveLength(landmarks.length);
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
	expect(tower.map((mark) => mark.properties.label)).toEqual(['Clock Tower']);
});

test('every landmark but Hostages Square, Kikar HaMedina and Atarim has its own drawn mark', () => {
	const plain = marks(landmarks, new Set(), false)
		.map((mark, index) => [landmarks[index]?.id, mark.properties.drawing])
		.filter(([, drawing]) => drawing === 'point')
		.map(([id]) => id);
	expect(plain.toSorted()).toEqual(['atarim-square', 'hostages-square', 'kikar-hamedina']);
});

const loaded = async (body: string, load: () => Promise<object | undefined>) => {
	vi.stubGlobal('dispatchEvent', () => true);
	vi.stubGlobal('fetch', () => Promise.resolve(new Response(body)));
	const file = await load();
	vi.unstubAllGlobals();
	return file;
};

test('a street file answered with a 404 page starts one recovery, because Chrome reports no rejection', async () => {
	const sent = vi.fn<(type: string) => boolean>(() => true);
	const arrived = vi.fn<() => void>();
	vi.stubGlobal('dispatchEvent', ({ type }: Event) => sent(type));
	vi.stubGlobal('fetch', () => Promise.resolve(new Response('<!doctype html>', { status: 404 })));
	vi.stubGlobal('navigator', { onLine: true });
	const file = await fetchStreets(arrived, () => {});
	expect(await fetchStreets(arrived, () => {})).toBeUndefined();
	vi.unstubAllGlobals();
	expect(file).toBeUndefined();
	expect(arrived).not.toHaveBeenCalled();
	expect(sent.mock.calls).toEqual([['vite:preloadError']]);
});

test('a file that failed while offline still starts one recovery when it is missing later', async () => {
	const sent = vi.fn<(type: Event) => boolean>(() => true);
	const connection = { onLine: false };
	vi.stubGlobal('dispatchEvent', sent);
	vi.stubGlobal('navigator', connection);
	vi.stubGlobal('fetch', () => Promise.reject(new TypeError('Failed to fetch')));
	await fetchAreas();
	connection.onLine = true;
	await fetchAreas();
	await fetchAreas();
	vi.unstubAllGlobals();
	expect(sent).toHaveBeenCalledTimes(2);
});

const damages: [string, (text: string) => string][] = [
	['is empty', () => ''],
	['is cut in the middle', (text) => text.slice(0, text.length / 2)],
	['has a wrong step', (text) => text.replace('"steps":"', '"steps":"#')],
	[
		'has too large a count',
		(text) => text.replace(/("points":\[+)\d+/u, (_, start) => `${start}1000000000`)
	],
	[
		'has an endless count',
		(text) => text.replace(/("points":\[+)\d+/u, (_, start) => `${start}1e999`)
	]
];

test.each(damages)('a places or areas file that %s counts as not loaded', async (_, damage) => {
	const places = readFileSync('static/places.json', 'utf8');
	const areas = readFileSync('static/areas.json', 'utf8');
	expect(damage(places)).not.toBe(places);
	expect(damage(areas)).not.toBe(areas);
	expect(await loaded(places, fetchPlaces)).toBeDefined();
	expect(await loaded(areas, fetchAreas)).toBeDefined();
	expect(await loaded(damage(places), fetchPlaces)).toBeUndefined();
	expect(await loaded(damage(areas), fetchAreas)).toBeUndefined();
});

const after = (ms: number) =>
	new Promise<string>((resolve) => {
		setTimeout(resolve, ms, 'file');
	});

const never = new Promise<string>(() => {});

test.each([
	['a file that hangs is given up 4 s after the map library', () => never, 5500, undefined, 9500],
	['a file that comes before the library is used at once', () => after(4000), 5500, 'file', 4000],
	['a file under 4 s behind the library is used', () => after(9400), 5500, 'file', 9400],
	['a slow library gives the file more time', () => after(60_000), 58_000, 'file', 60_000]
])('%s', async (_, file, library, got, at) => {
	vi.useFakeTimers();
	const start = Date.now();
	const result = inTime(file(), after(library)).then((data) => [data, Date.now() - start]);
	await vi.runAllTimersAsync();
	vi.useRealTimers();
	expect(await result).toEqual([got, at]);
});

test('a library that fails ends the wait for a file that hangs', async () => {
	const failed = Promise.reject(new Error('no library'));
	await expect(inTime(never, failed)).rejects.toThrow('no library');
});
