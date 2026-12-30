import { readFileSync } from 'node:fs';
import type {
	FillLayerSpecification,
	LayerSpecification,
	LineLayerSpecification
} from 'maplibre-gl';
import { expect, test } from 'vitest';
import { trees } from './boulevards';
import { cubicBezier, drying, inkLayers, lines, mapStyle, penWidths, wetInk } from './ink';
import { ground, type PlaceFile, unpackPlaces } from './places';
import { type Street, unpack } from './streets';
import { byZoom, mapTokens } from './tokens';

const declared = new Map(
	[
		...readFileSync(new URL('tokens.css', import.meta.url), 'utf8').matchAll(
			/(--[\w-]+):\s*([^;]+);/gu
		)
	].map(([, name, value]) => [name, value])
);
const tokens = mapTokens({ getPropertyValue: (name: string) => declared.get(name) ?? '' });
const paint = (id: string) => inkLayers(tokens).find((layer) => layer.id === id)?.paint;

test('a settled pen stroke is exactly as wide as the other named streets', () => {
	const settled = penWidths(tokens, 1);
	expect(settled.ink).toEqual(paint('ink')?.['line-width' as never]);
	expect(settled.casing).toEqual(paint('casing')?.['line-width' as never]);
});

test('wet ink is 1.7 times the ink width with a casing 4 px wider', () => {
	expect(penWidths(tokens, 1.7).ink).toEqual(byZoom(tokens.namedWidth, 1.7));
	expect(penWidths(tokens, 1.7).casing).toEqual(byZoom(tokens.namedWidth, 1.7, 4));
});

test('the easing curve starts at 0, ends at 1 and front-loads the motion', () => {
	const ease = cubicBezier('cubic-bezier(0.2, 0.7, 0.2, 1)');
	expect(ease(0)).toBeCloseTo(0, 5);
	expect(ease(1)).toBeCloseTo(1, 5);
	expect(ease(0.25)).toBeGreaterThan(0.5);
	expect(ease(0.5)).toBeGreaterThan(ease(0.25));
});

test('ink dries from its wet width to the settled one without widening again, and stays there', () => {
	const ease = cubicBezier(tokens.ease);
	const widths = [0, 0.25, 0.5, 0.75, 1].map((share) => drying(ease, share));
	expect(widths[0]).toBeCloseTo(wetInk, 5);
	expect(widths).toEqual(widths.toSorted((a, b) => b - a));
	expect(widths.at(-1)).toBeCloseTo(1, 5);
	expect(drying(ease, 3)).toBe(widths.at(-1));
});

test('a street under the pen hides its ink, casing and label by feature state, which reloads no tiles', () => {
	const underPen = ['case', ['boolean', ['feature-state', 'pen'], false], 0, 1];
	expect(paint('ink')?.['line-opacity' as never]).toEqual(underPen);
	expect(paint('casing')?.['line-opacity' as never]).toEqual(underPen);
	expect(paint('labels')?.['text-opacity' as never]).toEqual(underPen);
});

test('a street with only a number for a name shows it from zoom 15, and every other street at any zoom', () => {
	const labels = inkLayers(tokens).find((layer) => layer.id === 'labels');
	expect(labels?.layout?.['text-field' as never]).toEqual([
		'step',
		['zoom'],
		['case', ['>', ['to-number', ['get', 'he'], 0], 0], '', ['get', 'he']],
		15,
		['get', 'he']
	]);
	const { streets } = unpack(
		JSON.parse(readFileSync(new URL('../../static/streets.json', import.meta.url), 'utf8'))
	);
	expect(streets.filter(({ he }) => Number(he) > 0)).toHaveLength(370);
});

test('a landmark label is drawn under the ink and placed after the streets have claimed their room', () => {
	const symbols = inkLayers(tokens).filter((layer) => layer.type === 'symbol');
	expect(symbols.map((layer) => [layer.id, layer.source])).toEqual([
		['mark-labels', 'marks'],
		['beach-labels', 'marks'],
		['keep-clear', 'named'],
		['labels', 'named'],
		['marks', 'marks']
	]);
	const ids = inkLayers(tokens).map((layer) => layer.id);
	expect(ids.indexOf('mark-labels')).toBeLessThan(ids.indexOf('ink'));
});

test('the room kept clear along named streets is claimed but never drawn, so it costs no frame time', () => {
	const layer = inkLayers(tokens).find(({ id }) => id === 'keep-clear');
	expect(layer?.layout).toMatchObject({
		'icon-image': 'keep-clear',
		'icon-overlap': 'always',
		'symbol-spacing': 10
	});
	expect(layer?.paint).toEqual({ 'icon-opacity': 0 });
});

const fromGround = (
	layer: LayerSpecification
): layer is FillLayerSpecification | LineLayerSpecification =>
	'source' in layer && layer.source === 'ground';

const kinds = (places?: PlaceFile) =>
	ground(places).features.map(({ properties }) => properties.kind);

test('land, parks, water, coast and city share one source, and each layer picks its own shape', () => {
	const cityPlaces = unpackPlaces(
		JSON.parse(readFileSync(new URL('../../static/places.json', import.meta.url), 'utf8'))
	);
	const { sources, layers } = mapStyle([], tokens);
	expect(Object.keys(sources)).toEqual([
		'streets',
		'named',
		'pen',
		'trees',
		'ground',
		'beach',
		'marks'
	]);
	expect(layers.filter((layer) => fromGround(layer)).map(({ id, filter }) => [id, filter])).toEqual(
		[
			['land', ['==', ['get', 'kind'], 'land']],
			['city', ['==', ['get', 'kind'], 'city']],
			['park', ['==', ['get', 'kind'], 'park']],
			['city-edge', ['==', ['get', 'kind'], 'city']],
			['river', ['==', ['get', 'kind'], 'water']],
			['coast', ['==', ['get', 'kind'], 'coast']]
		]
	);
	expect(kinds(cityPlaces)).toEqual(['land', 'park', 'water', 'coast', 'city']);
	expect(kinds()).toEqual(['land', 'park', 'water', 'coast']);
});

test('the river is filled water above the city edge and under the coast and every street, with no bank line', () => {
	const ids = inkLayers(tokens).map((layer) => layer.id);
	expect(ids.indexOf('river')).toBeGreaterThan(ids.indexOf('city-edge'));
	expect(ids.indexOf('river')).toBeLessThan(ids.indexOf('coast'));
	expect(ids.indexOf('river')).toBeLessThan(ids.indexOf('pencil'));
	expect(paint('river')).toEqual({ 'fill-color': tokens.water });
	expect(ids).not.toContain('water');
});

test('a park is a green wash above the city fill and under the border, the water and every street, with no outline', () => {
	const ids = inkLayers(tokens).map((layer) => layer.id);
	expect(ids.slice(0, 7)).toEqual([
		'land',
		'city',
		'park',
		'casing',
		'pen-casing',
		'city-edge',
		'river'
	]);
	expect(paint('park')).toEqual({ 'fill-color': tokens.park });
});

test('the paper casing lies under the pencil, so a pencil street that meets named ink touches it, and under the woken colour, which is put below the city edge', () => {
	const ids = inkLayers(tokens).map((layer) => layer.id);
	expect(ids.indexOf('casing')).toBeLessThan(ids.indexOf('pencil'));
	expect(ids.indexOf('pen-casing')).toBeLessThan(ids.indexOf('pencil'));
	expect(ids.indexOf('casing')).toBeLessThan(ids.indexOf('city-edge'));
	expect(ids.indexOf('pen-casing')).toBeLessThan(ids.indexOf('city-edge'));
});

const piece = (east: number, north: number): [number, number][] => [
	[34.78, 32.08],
	[34.78 + east, 32.08 + north]
];

const street = (pieces: [number, number][][]) =>
	({ code: 1, he: 'המדינה', en: [], km: 1, lines: pieces }) satisfies Street;

test('a short street in pieces carries its name once, on its longest piece on the ground', () => {
	const across = piece(0.001, 0);
	const along = piece(0, 0.0009);
	const stub = piece(0.0001, 0);
	expect(lines([street([across, along, stub])], true)).toEqual({
		type: 'FeatureCollection',
		features: [
			{
				type: 'Feature',
				id: 1,
				properties: { he: 'המדינה' },
				geometry: { type: 'MultiLineString', coordinates: [along] }
			},
			{
				type: 'Feature',
				id: 1,
				properties: {},
				geometry: { type: 'MultiLineString', coordinates: [across, stub] }
			}
		]
	});
});

test('every piece of a street at least half a kilometre long carries its name', () => {
	const long = piece(0, 0.02);
	const half = piece(0, 0.0046);
	const short = piece(0, 0.0044);
	expect(lines([street([short, long, half])], true)).toEqual({
		type: 'FeatureCollection',
		features: [
			{
				type: 'Feature',
				id: 1,
				properties: { he: 'המדינה' },
				geometry: { type: 'MultiLineString', coordinates: [long, half] }
			},
			{
				type: 'Feature',
				id: 1,
				properties: {},
				geometry: { type: 'MultiLineString', coordinates: [short] }
			}
		]
	});
});

test('a street that is not named carries no name, and all its pieces are one feature', () => {
	const pieces = [piece(0, 0.02), piece(0, 0.0001)];
	expect(lines([street(pieces)])).toEqual({
		type: 'FeatureCollection',
		features: [
			{
				type: 'Feature',
				id: 1,
				properties: {},
				geometry: { type: 'MultiLineString', coordinates: pieces }
			}
		]
	});
});

test('only a named boulevard gets trees, the same ones every time and none on a cross street', () => {
	const across = (code: number, east: number): Street => ({
		...street([
			[
				[34.78 + east, 32.07],
				[34.78 + east, 32.09]
			]
		]),
		code
	});
	const nordau = { ...street([piece(0.01, 0)]), code: 197 };
	const all = [nordau, across(1, 0.003), across(2, 0.006)];
	const { features } = trees(all, all);
	expect(new Set(features.map(({ id }) => id))).toEqual(new Set([197]));
	expect(trees(all, all).features).toEqual(features);
	const gaps = features.flatMap(({ geometry: { coordinates } }) =>
		[0.003, 0.006].map((east) => Math.abs(coordinates[0] - 34.78 - east))
	);
	expect(Math.min(...gaps)).toBeGreaterThan(0.00003);
	expect(trees([across(1, 0)], all).features).toEqual([]);
	const ids = inkLayers(tokens).map(({ id }) => id);
	expect(ids.indexOf('boulevard-trees')).toBeLessThan(ids.indexOf('ink'));
});
