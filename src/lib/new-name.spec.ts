import { readFileSync } from 'node:fs';
import type { Map as MapLibre } from 'maplibre-gl';
import { afterEach, expect, test, vi } from 'vitest';
import { clearAt, km, newName } from './new-name';
import { unpack } from './streets';

const cityStreets = unpack(
	JSON.parse(readFileSync(new URL('../../static/streets.json', import.meta.url), 'utf8'))
).streets;
const inCity = (name: string, zoom: number, clear?: Parameters<typeof newName>[2]) => {
	const found = cityStreets.find(({ he }) => he === name);
	if (!found) throw new Error(`no street ${name}`);
	return newName(found, zoom, clear);
};

test('the street just named has its name along it where it fits between corners, or level beside it', () => {
	expect(inCity('דיזנגוף', 14.9).geometry.type).toBe('LineString');
	expect(inCity('פלומר', 14.9)).toMatchObject({
		properties: { he: 'פלומר', anchor: 'top' },
		geometry: { type: 'Point' }
	});
	expect(inCity('קדש ברנע', 13)).toMatchObject({
		properties: { anchor: 'left' },
		geometry: { type: 'Point' }
	});
	expect(inCity('קדש ברנע', 16).geometry.type).toBe('LineString');
});

test('a long street has its name along it as soon as the view on screen has room for it', () => {
	expect(inCity('אבן גבירול', 11.8).geometry.type).toBe('LineString');
});

test('the name is written on the part of the street that is in view and clear of landmarks', () => {
	const south = 32.078;
	const { geometry } = inCity('דיזנגוף', 14.9, ([, lat]) => lat < south);
	const written = geometry.coordinates as [number, number][];
	expect(km(written)).toBeGreaterThan(0.1);
	expect(written.every(([, lat]) => lat < south)).toBe(true);
	expect(inCity('דיזנגוף', 14.9, () => false).geometry.type).toBe('LineString');
});

const box = (left: number, top: number, right: number, bottom: number) => ({
	getBoundingClientRect: () => ({ left, top, right, bottom })
});

afterEach(() => vi.unstubAllGlobals());

test('a place is clear when the coming view shows it away from landmarks, the note and the button', () => {
	vi.stubGlobal('document', { querySelectorAll: () => [box(0, 300, 400, 400)] });
	const target: Pick<MapLibre, 'getContainer' | 'getZoom' | 'project'> = {
		getContainer: () => box(0, 100, 400, 400) as HTMLElement,
		getZoom: () => 12,
		project: ([x, y]: [number, number]) => ({ x, y }) as ReturnType<MapLibre['project']>
	};
	const landmark = {
		id: '',
		he: '',
		en: '',
		lon: 0,
		lat: 0,
		respectful: false,
		labelGate: [],
		near: []
	};
	const clear = clearAt(target as MapLibre, [50, 0], 13, [landmark]);
	const places: [number, number][] = [
		[0, 0],
		[14, 0],
		[16, 0],
		[50, 9],
		[50, 11],
		[149, 0],
		[151, 0]
	];
	expect(places.map((place) => clear(place))).toEqual([
		false,
		false,
		true,
		true,
		false,
		true,
		false
	]);
});
