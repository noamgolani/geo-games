import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { inkLayers, mapStyle } from './ink';
import { ground as groundOf, marks, type PlaceFile, unpackPlaces } from './places';
import { beachLabels, edgesIn, jointsIn, sandsIn } from './sand';
import { byZoom, mapTokens } from './tokens';

const declared = new Map(
	[
		...readFileSync(new URL('tokens.css', import.meta.url), 'utf8').matchAll(
			/(--[\w-]+):\s*([^;]+);/gu
		)
	].map(([, name, value]) => [name, value])
);
const tokens = mapTokens({ getPropertyValue: (name: string) => declared.get(name) ?? '' });
const cityPlaces = unpackPlaces(
	JSON.parse(readFileSync(new URL('../../static/places.json', import.meta.url), 'utf8'))
);
const layerOf = (id: string) => inkLayers(tokens).find((layer) => layer.id === id);
const paint = (id: string) => layerOf(id)?.paint;
const filterOf = (id: string) => {
	const layer = layerOf(id);
	return layer && 'filter' in layer ? layer.filter : undefined;
};

test('a beach lies above the parks and the water, under the coast, the streets and the labels', () => {
	const ids = inkLayers(tokens).map((layer) => layer.id);
	expect(ids.slice(ids.indexOf('river'), ids.indexOf('coast') + 1)).toEqual([
		'river',
		'beach-pencil',
		'beach-ink',
		'beach',
		'beach-spread',
		'beach-joint',
		'coast'
	]);
	expect(ids.indexOf('coast')).toBeLessThan(ids.indexOf('pencil'));
});

test('the first style already holds the ground, the beaches, the landmarks and the colour outside the city', () => {
	const landmarks = JSON.parse(
		readFileSync(new URL('../../static/landmarks.json', import.meta.url), 'utf8')
	);
	const first = {
		ground: groundOf(cityPlaces).features,
		beach: [...sandsIn(cityPlaces), ...edgesIn(cityPlaces), jointsIn(cityPlaces)],
		marks: marks(landmarks, new Set(), false)
	};
	const { sources, layers } = mapStyle([], tokens, tokens.outside, first);
	for (const [id, features] of Object.entries(first)) {
		expect(features).not.toEqual([]);
		expect(sources[id]).toMatchObject({ data: { type: 'FeatureCollection', features } });
	}
	expect(layers.find(({ id }) => id === 'land')?.paint).toEqual({ 'fill-color': tokens.outside });
});

type Shown = boolean | number | string | Shown[];

const when = (state: string, on: Shown, off: Shown): Shown[] => [
	'case',
	['boolean', ['feature-state', state], false],
	on,
	off
];

test('naming a beach or a port swaps the pencil on its edge for ink by feature state, which reloads no tiles', () => {
	expect(paint('beach-pencil')?.['line-opacity' as never]).toEqual(when('named', 0, 1));
	expect(paint('beach-ink')?.['line-opacity' as never]).toEqual(when('named', 1, 0));
	expect(paint('beach-ink')?.['line-color' as never]).toBe(tokens.named);
	expect(['beach-pencil', 'beach-ink'].map((id) => filterOf(id))).toEqual([
		['has', 'edge'],
		['has', 'edge']
	]);
});

test('the edge of a shore place is left open along its joints, so no ink curls round the paper break', () => {
	const joints = new Set(cityPlaces.joints.flat().map(String));
	const edges = edgesIn(cityPlaces);
	expect(edges.map(({ id }) => id)).toEqual(sandsIn(cityPlaces).map(({ id }) => id));
	const jointEnds = edges
		.flatMap(({ geometry }) => geometry.coordinates)
		.flatMap((piece) =>
			piece
				.slice(1)
				.map(
					(point, index) => [piece[index], point].filter((end) => joints.has(String(end))).length
				)
		);
	expect(Math.max(...jointEnds)).toBe(1);
	const gordon = edges.filter(({ id }) => id === 4).flatMap(({ geometry }) => geometry.coordinates);
	expect(
		gordon.map((piece) => [piece.at(0), piece.at(-1)].map((end) => joints.has(String(end))))
	).toEqual([
		[true, true],
		[true, true]
	]);
	const caps = ['beach-pencil', 'beach-ink', 'beach-joint'].map((id) => layerOf(id)?.layout);
	expect(caps.map((layout) => layout?.['line-cap' as never])).toEqual(['butt', 'butt', 'round']);
});

test('a beach and a port get their colour back with their neighbourhood, by feature state, and keep it when named', () => {
	const ground = [
		'case',
		['==', ['get', 'kind'], 'beach'],
		when('awake', tokens.awakeSand, tokens.sand),
		when('awake', tokens.awakeShore, tokens.shore)
	];
	expect(paint('beach')).toEqual({ 'fill-color': ground });
	expect(paint('beach-spread')?.['line-color' as never]).toEqual(ground);
});

const luminance = (color: string) => {
	const [red = 0, green = 0, blue = 0] = [1, 3, 5].map((at) => {
		const share = Number.parseInt(color.slice(at, at + 2), 16) / 255;
		return share <= 0.04 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
	});
	return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
};

const contrast = (one: string, other: string) => {
	const [light = 0, dark = 0] = [luminance(one), luminance(other)].toSorted((a, b) => b - a);
	return (light + 0.05) / (dark + 0.05);
};

test.each([
	['muted', tokens.paper, tokens.sand, tokens.shore],
	['awake', tokens.awake, tokens.awakeSand, tokens.awakeShore]
])(
	'on %s land a port is fainter than a pencil street, a street still shows on it, and ink stands out on the whole shore',
	(_, land, sand, port) => {
		expect(contrast(port, land)).toBeLessThan(contrast(tokens.unnamed, land) / 1.5);
		expect(contrast(tokens.unnamed, port)).toBeGreaterThan(1.75);
		expect(contrast(tokens.named, port)).toBeGreaterThan(7);
		expect(contrast(tokens.named, sand)).toBeGreaterThan(7);
	}
);

test('a joint is a break in the paper colour, drawn only along the joints', () => {
	expect(filterOf('beach-joint')).toEqual(['has', 'joint']);
	expect(paint('beach-joint')?.['line-color' as never]).toBe(tokens.paper);
	expect(paint('beach-joint')?.['line-width' as never]).toEqual(
		byZoom([
			[11, 1.2 * 0.7 + 0.4 * 3],
			[13, 1.2 + 0.4],
			[15, 1.2 * 1.6],
			[17, 1.2 * 3]
		])
	);
	expect(jointsIn(cityPlaces).geometry.coordinates).toHaveLength(26);
	const [missing]: PlaceFile[] = [];
	expect(jointsIn(missing).geometry.coordinates).toEqual([]);
});

const edgeOf = (beach: number, port: number) => [
	'case',
	['==', ['get', 'edge'], 'beach'],
	beach,
	port
];

test('at whole-city zoom the sand spreads 3 px inland, a named edge shows 1.8 px outside a beach and 1.2 px outside a port, and close up both keep their true shape', () => {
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
	expect(paint('beach-ink')?.['line-width' as never]).toEqual([
		'interpolate',
		['exponential', 1.5],
		['zoom'],
		11,
		edgeOf(2 * 1.8 + 3, 2 * 1.2 + 3),
		13,
		edgeOf(2 * 1.8 + 1, 2 * 1.8 + 1),
		15,
		edgeOf(2 * 2.6, 2 * 2.6),
		17,
		edgeOf(2 * 4.2, 2 * 4.2)
	]);
});

test('at whole-city zoom the named edge of a port is thinner than a beach has, and heavier than its pencil', () => {
	expect(tokens.portNamedWidth).toEqual([[11, 1.2], ...tokens.beachNamedWidth.slice(1)]);
	expect(tokens.beachNamedWidth).toContainEqual([11, 1.8]);
	expect(tokens.beachUnnamedWidth).toContainEqual([11, 0.7]);
});

const whole = sandsIn(cityPlaces);

test('the 27 shore places are read with their code as the feature id, and none from a file without them', () => {
	expect(whole.map(({ id }) => id).toSorted((a, b) => a - b)).toEqual(
		Array.from({ length: 27 }, (_, index) => index + 1)
	);
	expect(sandsIn({ ...cityPlaces, features: [] })).toEqual([]);
});

const labels = (named: number[], english: boolean) =>
	beachLabels(whole, new Set(named), english).map(({ properties }) => properties);

test('a beach carries its label only once it is named, in the language on screen', () => {
	expect(labels([], false)).toEqual([]);
	expect(labels([4], false)).toEqual([{ beach: 'גורדון' }]);
	expect(labels([4], true)).toEqual([{ beach: 'Gordon' }]);
	expect(labels([24], false)).toEqual([{ beach: 'נמל תל אביב' }]);
});

test('a beach label hangs from the sea side of its sand, halfway along it', () => {
	const sands = sandsIn({
		type: 'FeatureCollection',
		joints: [],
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
	expect(beachLabels(sands, new Set([1]), false)[0]?.geometry.coordinates).toEqual([1, 1]);
});
