import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { beachesIn, beachLabels } from './beaches';
import { inkLayers } from './ink';
import type { PlaceFile } from './places';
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

test('a beach lies above the parks and the water, under the coast, the streets and the labels', () => {
	const ids = inkLayers(tokens).map((layer) => layer.id);
	expect(ids.slice(ids.indexOf('river'), ids.indexOf('coast') + 1)).toEqual([
		'river',
		'beach-pencil',
		'beach-revealed',
		'beach',
		'beach-spread',
		'beach-ink',
		'coast'
	]);
	expect(ids.indexOf('coast')).toBeLessThan(ids.indexOf('casing'));
	expect(paint('beach')).toEqual({ 'fill-color': '#e0b866' });
});

const ifNamed = (named: number, unnamed: number) => [
	'case',
	['boolean', ['feature-state', 'named'], false],
	named,
	unnamed
];

test('naming a beach swaps pencil for ink by feature state, which reloads no tiles', () => {
	expect(paint('beach-pencil')?.['line-opacity' as never]).toEqual(ifNamed(0, 1));
	expect(paint('beach-revealed')?.['line-opacity' as never]).toEqual(ifNamed(0, 1));
	expect(paint('beach-ink')?.['line-opacity' as never]).toEqual(ifNamed(1, 0));
	expect(paint('beach-ink')?.['line-color' as never]).toBe(tokens.named);
});

test('at whole-city zoom the sand spreads 3 px inland, and close up it keeps its true outline', () => {
	expect(paint('beach-spread')?.['line-width' as never]).toEqual(
		byZoom([
			[11, 3],
			[13, 1],
			[15, 0],
			[17, 0]
		])
	);
	expect(paint('beach-spread')?.['line-translate' as never]).toEqual([
		'interpolate',
		['exponential', 1.5],
		['zoom'],
		11,
		['literal', [1.5, 0]],
		13,
		['literal', [0.5, 0]],
		15,
		['literal', [0, 0]],
		17,
		['literal', [0, 0]]
	]);
	expect(paint('beach-ink')?.['line-width' as never]).toEqual(
		byZoom([
			[11, 2.8],
			[13, 2.6],
			[15, 3.6],
			[17, 6]
		])
	);
});

const cityPlaces: PlaceFile = JSON.parse(
	readFileSync(new URL('../../static/places.json', import.meta.url), 'utf8')
);
const thirteen = beachesIn(cityPlaces);

test('the 13 beaches are read with their code as the feature id, and none from a file without them', () => {
	expect(thirteen.map(({ id }) => id).toSorted((a, b) => a - b)).toEqual(
		Array.from({ length: 13 }, (_, index) => index + 1)
	);
	expect(beachesIn({ ...cityPlaces, features: [] })).toEqual([]);
});

const labels = (named: number[], english: boolean, ended = false) =>
	beachLabels(thirteen, new Set(named), english, ended).map(({ properties }) => properties);

test('a beach carries its label only once it is named, in the language on screen', () => {
	expect(labels([], false)).toEqual([]);
	expect(labels([4], false)).toEqual([{ beach: 'גורדון', known: true }]);
	expect(labels([4], true)).toEqual([{ beach: 'Gordon', known: true }]);
	const after = labels([4], true, true);
	expect(after).toHaveLength(13);
	expect(after.filter(({ known }) => known)).toEqual([{ beach: 'Gordon', known: true }]);
});

test('a beach label hangs from the sea side of its sand, halfway along it', () => {
	const sands = beachesIn({
		type: 'FeatureCollection',
		features: [
			{
				type: 'Feature',
				properties: { kind: 'beach', code: 1, he: 'א', en: 'A' },
				geometry: {
					type: 'Polygon',
					coordinates: [
						[
							[0, 0],
							[4, 0],
							[4, 2],
							[2, 2],
							[0, 0]
						]
					]
				}
			}
		]
	});
	expect(beachLabels(sands, new Set([1]), false, false)[0]?.geometry.coordinates).toEqual([1, 1]);
});
