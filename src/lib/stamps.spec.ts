import { readFileSync } from 'node:fs';
import type { Map as MapLibre } from 'maplibre-gl';
import { expect, test } from 'vitest';
import { inkLayers } from './ink';
import { shores, unpackAreas, unpackPlaces } from './places';
import {
	type AreaFile,
	areaLayer,
	areasOf,
	openStamps,
	type Stamp,
	stampFeatures,
	stampLayer
} from './stamps';
import { mapTokens } from './tokens';

const declared = new Map(
	[
		...readFileSync(new URL('tokens.css', import.meta.url), 'utf8').matchAll(
			/(--[\w-]+):\s*([^;]+);/gu
		)
	].map(([, name, value]) => [name, value])
);
const tokens = mapTokens({ getPropertyValue: (name: string) => declared.get(name) ?? '' });

const read = (name: string) =>
	JSON.parse(readFileSync(new URL(`../../static/${name}`, import.meta.url), 'utf8'));
const cityAreas = unpackAreas(read('areas.json'));
const cityPlaces = unpackPlaces(read('places.json'));
const { parks } = shores(cityPlaces);

const maozAviv: Stamp = { code: 16, name: 'מעוז אביב', label: [34.8139, 32.1114], total: 5 };
const neveTzedek: Stamp = { code: 39, name: 'נוה צדק', label: [34.765, 32.06], total: 87 };

test('a name stands on the label point of its neighbourhood', () => {
	expect(stampFeatures([maozAviv]).features).toEqual([
		{
			type: 'Feature',
			properties: { name: 'מעוז אביב', total: 5, far: 'מעוז אביב' },
			geometry: { type: 'Point', coordinates: [34.8139, 32.1114] }
		}
	]);
});

test('a name is ink with no frame, at every zoom, and gives way to a larger neighbourhood', () => {
	const { layout, paint, minzoom } = stampLayer(tokens);
	expect(paint?.['text-color']).toBe(tokens.named);
	expect(minzoom).toBeUndefined();
	expect(paint?.['text-halo-width']).toEqual([
		'interpolate',
		['linear'],
		['zoom'],
		11,
		2.5,
		15,
		4.5
	]);
	expect(layout).not.toHaveProperty('icon-image');
	expect(layout).not.toHaveProperty('text-allow-overlap');
	expect(layout?.['symbol-sort-key']).toEqual(['-', ['get', 'total']]);
});

test('a name is smaller while the whole city is in view, never under 10 px, and as large as before from zoom 13', () => {
	expect(stampLayer(tokens).layout?.['text-size']).toEqual([
		'interpolate',
		['linear'],
		['zoom'],
		11,
		10,
		12,
		11.5,
		13,
		15,
		15,
		19
	]);
});

test('at city view a name gives way to a larger neighbourhood close to it, and shows from zoom 12', () => {
	const beside: Stamp = { code: 38, name: 'קטנה', label: [34.775, 32.065], total: 20 };
	const further: Stamp = { code: 40, name: 'רחוקה', label: [34.79, 32.065], total: 10 };
	const { features } = stampFeatures([beside, further, neveTzedek]);
	expect(features.map(({ properties }) => [properties.name, properties.far])).toEqual([
		['נוה צדק', 'נוה צדק'],
		['קטנה', ''],
		['רחוקה', 'רחוקה']
	]);
	expect(stampLayer(tokens).layout?.['text-field']).toEqual([
		'step',
		['zoom'],
		['get', 'far'],
		12,
		['get', 'name']
	]);
});

test('a landmark icon claims its room before a name, which steps above or below it', () => {
	expect(opened().layers).toContainEqual(['stamps', 'marks']);
	expect(inkLayers(tokens).at(-1)?.id).toBe('marks');
	expect(stampLayer(tokens).layout).toMatchObject({
		'text-variable-anchor': ['center', 'top', 'bottom'],
		'text-radial-offset': ['step', ['zoom'], 0.9, 13, 0.5],
		'text-padding': ['step', ['zoom'], 0, 13, 2]
	});
});

test('an edge shared by two areas is stored once and read backwards for the second', () => {
	const file: AreaFile = {
		codes: [1, 2],
		edges: [
			[
				[0, 0],
				[1, 0]
			],
			[
				[1, 0],
				[1, 1],
				[0, 0]
			],
			[
				[0, 0],
				[1, -1],
				[1, 0]
			]
		],
		areas: [[[0, 1]], [[-1, 2]]],
		parks: [2],
		beaches: []
	};
	const { features } = areasOf(file, [[[[5, 5]]]], tokens);
	expect(features.map(({ id, properties }) => [id, properties.color])).toEqual([
		[1, tokens.awake],
		[2, tokens.awake],
		[2, tokens.awakePark]
	]);
	expect(features.map(({ geometry }) => JSON.stringify(geometry.coordinates))).toEqual([
		'[[[[0,0],[1,0],[1,0],[1,1],[0,0]]]]',
		'[[[[1,0],[0,0],[0,0],[1,-1],[1,0]]]]',
		'[[[[5,5]]]]'
	]);
});

test('every ring in the city file closes, and every park and beach has a neighbourhood', () => {
	const { features, beaches } = areasOf(cityAreas, parks, tokens);
	const land = features.slice(0, cityAreas.codes.length);
	expect(land).toHaveLength(71);
	for (const { geometry } of land)
		for (const [ring = []] of geometry.coordinates) {
			expect(ring.length).toBeGreaterThan(3);
			expect(ring.at(-1)).toEqual(ring[0]);
		}
	expect(cityAreas.parks).toHaveLength(parks.length);
	const known = new Set(cityAreas.codes);
	expect(
		[...cityAreas.parks, ...beaches.map(([, area]) => area)].every((id) => known.has(id))
	).toBe(true);
	expect(beaches).toHaveLength(27);
});

const opened = () => {
	const awake = new Map<string, unknown>();
	const layers: [string, string | undefined][] = [];
	const calls = { state: 0, names: 0 };
	const target: Pick<MapLibre, 'addSource' | 'addLayer' | 'getSource' | 'setFeatureState' | 'on'> =
		{
			on: () => ({ unsubscribe: () => {} }),
			addSource: () => target as MapLibre,
			addLayer({ id }, before) {
				layers.push([id, before]);
				return target as MapLibre;
			},
			getSource() {
				calls.names += 1;
			},
			setFeatureState({ source, id }, state) {
				calls.state += 1;
				awake.set(`${source} ${id}`, state.awake);
				return target as MapLibre;
			}
		};
	const draw = openStamps(target as MapLibre, tokens, cityAreas, parks);
	return { draw, awake, layers, calls };
};

test('the colour goes under the city edge, the water and the streets, with no outline', () => {
	expect(opened().layers).toEqual([
		['areas', 'city-edge'],
		['stamps', 'marks']
	]);
	expect(areaLayer.type).toBe('fill');
	expect(areaLayer.paint).toEqual({
		'fill-color': ['get', 'color'],
		'fill-opacity': ['case', ['boolean', ['feature-state', 'awake'], false], 1, 0]
	});
});

test('a completed neighbourhood wakes with its beaches, and sleeps again after starting over', () => {
	const { draw, awake } = opened();
	draw([neveTzedek]);
	expect(Object.fromEntries(awake)).toEqual({
		'areas 39': true,
		'beach 11': true,
		'beach 18': true
	});
	draw([maozAviv]);
	expect(Object.fromEntries(awake)).toEqual({
		'areas 39': false,
		'beach 11': false,
		'beach 18': false,
		'areas 16': true
	});
	draw([]);
	expect([...awake.values()]).not.toContain(true);
});

test('a port wakes with its neighbourhood, beside its beaches', () => {
	const { draw, awake } = opened();
	draw([{ ...neveTzedek, code: 30 }]);
	expect([...awake.keys()].toSorted()).toEqual([
		'areas 30',
		'beach 21',
		'beach 22',
		'beach 23',
		'beach 5',
		'beach 8',
		'beach 9'
	]);
});

test('a guess that completes nothing leaves the map alone', () => {
	const { draw, calls } = opened();
	draw([neveTzedek]);
	const before = { ...calls };
	draw([neveTzedek]);
	expect(before).toEqual({ state: 3, names: 1 });
	expect(calls).toEqual(before);
});
