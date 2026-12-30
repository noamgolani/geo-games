import { readdirSync, readFileSync } from 'node:fs';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { locator, onTheMap } from './here.svelte';
import { outlines, type PlaceFile } from './places';
import { en, he } from './strings.ts';

const square: [number, number][][] = [
	[
		[34, 32],
		[35, 32],
		[35, 33],
		[34, 33],
		[34, 32]
	]
];

const device = () => {
	const watches = new Map<number, [PositionCallback, PositionErrorCallback]>();
	const old = new Map<number, [PositionCallback, PositionErrorCallback]>();
	let started = 0;
	const watchPosition = vi.fn<
		(found: PositionCallback, lost: PositionErrorCallback, options?: PositionOptions) => number
	>((found, lost) => {
		started += 1;
		watches.set(started, [found, lost]);
		old.set(started, [found, lost]);
		return started;
	});
	const query = vi.fn<Permissions['query']>();
	const getCurrentPosition = vi.fn<Geolocation['getCurrentPosition']>();
	const clearWatch = vi.fn<Geolocation['clearWatch']>((id) => {
		watches.delete(id);
	});
	vi.stubGlobal('navigator', {
		geolocation: { watchPosition, clearWatch, getCurrentPosition },
		permissions: { query }
	});
	const moveTo = (longitude: number, latitude: number, to = watches, accuracy = 10) => {
		for (const [found] of to.values())
			found({
				coords: {
					longitude,
					latitude,
					accuracy,
					altitude: null,
					altitudeAccuracy: null,
					heading: null,
					speed: null,
					toJSON: () => ''
				},
				timestamp: 0,
				toJSON: () => ''
			});
	};
	const fail = (code: number, to = watches) => {
		for (const [, lost] of to.values())
			lost({
				code,
				message: '',
				PERMISSION_DENIED: 1,
				POSITION_UNAVAILABLE: 2,
				TIMEOUT: 3
			});
	};
	return { watches, old, watchPosition, query, getCurrentPosition, moveTo, fail };
};

let phone = device();
let lines: (string | undefined)[] = [];
const located = () =>
	locator(
		() => square,
		(line) => lines.push(line?.en)
	);

beforeEach(() => {
	phone = device();
	lines = [];
});

afterEach(() => {
	vi.unstubAllGlobals();
});

test('nothing asks for the location before the tap', () => {
	const here = located();
	here.stop();
	expect([here.on, here.at]).toEqual([false, undefined]);
	expect(phone.watchPosition).not.toHaveBeenCalled();
	expect(phone.getCurrentPosition).not.toHaveBeenCalled();
	here.toggle();
	expect(phone.watchPosition).toHaveBeenCalledOnce();
	expect(phone.query).not.toHaveBeenCalled();
});

test('only the module behind the button touches the location, and nothing asks the Permissions API', () => {
	const sources = readdirSync('src', { recursive: true, encoding: 'utf8' }).filter((path) =>
		/(?<!\.spec)\.(?:ts|svelte|html)$/u.test(path)
	);
	const using = (word: RegExp) =>
		sources.filter((path) => word.test(readFileSync(`src/${path}`, 'utf8')));
	expect(using(/geolocation|GeolocateControl/u)).toEqual(['lib/here.svelte.ts']);
	expect(using(/navigator\.permissions|permissions\.query/u)).toEqual([]);
});

test('inside the city the dot follows the player, and one line says so', () => {
	const here = located();
	here.toggle();
	expect(here.on).toBe(true);
	phone.moveTo(34.5, 32.5);
	phone.moveTo(34.6, 32.5);
	expect(here.at).toEqual([34.6, 32.5]);
	expect(lines).toEqual([en.here_wait, en.here_found]);
});

test('outside the city there is a line, no dot, and the watch ends', () => {
	const here = located();
	here.toggle();
	phone.moveTo(36, 32.5);
	expect([here.on, here.at]).toEqual([false, undefined]);
	expect(phone.watches.size).toBe(0);
	expect(lines.at(-1)).toBe(en.here_outside);
});

test.each([
	['refused, or an insecure page', 1],
	['unavailable', 2],
	['timed out', 3]
])('%s: a line, and the button can be tried again', (_, code) => {
	const here = located();
	here.toggle();
	phone.fail(code);
	expect([here.on, here.at]).toEqual([false, undefined]);
	expect(lines.at(-1)).toBe(en.here_lost);
	here.toggle();
	phone.moveTo(34.5, 32.5);
	expect(here.at).toEqual([34.5, 32.5]);
});

test('a second tap, or a hidden page, ends the watch and removes the dot and its line', () => {
	const here = located();
	here.toggle();
	phone.moveTo(34.5, 32.5);
	here.toggle();
	expect([here.on, here.at]).toEqual([false, undefined]);
	expect(phone.watches.size).toBe(0);
	expect(lines.at(-1)).toBeUndefined();
	expect(phone.watchPosition).toHaveBeenCalledOnce();
});

test.each([
	['west', 34, 32.5],
	['east', 35, 32.5],
	['south', 34.5, 32],
	['north', 34.5, 33]
])('a player on the %s edge is on the map, and 100 metres past it is not', (_, x, y) => {
	expect(onTheMap([x, y], square)).toBe(true);
	const away: [number, number] = [x + (x - 34.5) * 0.002, y + (y - 32.5) * 0.002];
	expect(onTheMap(away, square)).toBe(false);
});

test('the real border holds Dizengoff Square and leaves out Ramat Gan, Bat Yam and the sea', () => {
	const places: PlaceFile = JSON.parse(readFileSync('static/places.json', 'utf8'));
	const rings = outlines(
		places.features
			.filter(({ properties }) => properties.kind === 'city')
			.map(({ geometry }) => ({ geometry }))
	);
	const inCity = (longitude: number, latitude: number) => onTheMap([longitude, latitude], rings);
	expect(inCity(34.774, 32.0779)).toBe(true);
	expect([inCity(34.8248, 32.0823), inCity(34.75, 32.017), inCity(34.74, 32.09)]).toEqual([
		false,
		false,
		false
	]);
});

test('every line is written in both languages', () => {
	for (const key of ['here', 'here_wait', 'here_found', 'here_outside', 'here_lost'] as const)
		expect(he[key]).not.toBe(en[key]);
});

test('a late position from a watch that was turned off does not bring the dot back', () => {
	const here = located();
	here.toggle();
	here.toggle();
	phone.moveTo(34.5, 32.5, phone.old);
	expect([here.on, here.at]).toEqual([false, undefined]);
});

test('a late error from an old watch does not stop a new one', () => {
	const here = located();
	here.toggle();
	here.toggle();
	here.toggle();
	phone.fail(1, new Map([...phone.old].slice(0, 1)));
	expect(here.on).toBe(true);
	expect(phone.watches.size).toBe(1);
});

test('a position good to 100 metres shows the dot, and a rougher one keeps waiting', () => {
	const here = located();
	here.toggle();
	phone.moveTo(34.5, 32.5, phone.watches, 101);
	expect([here.on, here.at, lines.at(-1)]).toEqual([true, undefined, en.here_wait]);
	phone.moveTo(34.5, 32.5, phone.watches, 100);
	expect(here.at).toEqual([34.5, 32.5]);
});

test('15 seconds of rough positions end the watch with the unavailable line, and a found player stays', () => {
	vi.useFakeTimers();
	const here = located();
	here.toggle();
	phone.moveTo(34.5, 32.5, phone.watches, 500);
	vi.advanceTimersByTime(15_000);
	expect([here.on, lines.at(-1)]).toEqual([false, en.here_lost]);
	here.toggle();
	phone.moveTo(34.5, 32.5);
	vi.advanceTimersByTime(15_000);
	expect([here.on, here.at]).toEqual([true, [34.5, 32.5]]);
	vi.useRealTimers();
});

test('a player who is slow to allow is not told the location is unavailable', () => {
	vi.useFakeTimers();
	const here = located();
	here.toggle();
	vi.advanceTimersByTime(60_000);
	expect([here.on, lines.at(-1)]).toEqual([true, en.here_wait]);
	phone.moveTo(34.5, 32.5, phone.watches, 500);
	vi.advanceTimersByTime(14_999);
	expect(here.on).toBe(true);
	vi.advanceTimersByTime(1);
	expect([here.on, lines.at(-1)]).toEqual([false, en.here_lost]);
	vi.useRealTimers();
});
