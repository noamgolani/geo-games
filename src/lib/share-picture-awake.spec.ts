import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { shores, unpackPlaces } from './places';
import sample from './sample-streets.json';
import { sharePicture } from './share-picture';
import { areasOf } from './stamps';
import { unpack } from './streets';
import { pictureTokens } from './tokens';

const declared = new Map(
	[
		...readFileSync(new URL('tokens.css', import.meta.url), 'utf8').matchAll(
			/(--[\w-]+):\s*([^;]+);/gu
		)
	].map(([, name, value]) => [name, value])
);
const tokens = pictureTokens({ getPropertyValue: (name: string) => declared.get(name) ?? '' });
const waters = unpackPlaces(
	JSON.parse(readFileSync(new URL('../../static/places.json', import.meta.url), 'utf8'))
);
const { parks } = shores(waters);
const areas = areasOf(
	{
		codes: [16, 20],
		edges: [
			[
				[34.77, 32.07],
				[34.78, 32.07],
				[34.78, 32.08],
				[34.77, 32.07]
			],
			[
				[34.77, 32.07],
				[34.78, 32.07],
				[34.78, 32.08],
				[34.77, 32.07]
			]
		],
		areas: [[[0]], [[1]]],
		parks: [16, 20],
		beaches: [
			[4, 16],
			[21, 16],
			[24, 16]
		]
	},
	parks.slice(0, 2),
	tokens
);

const drawn = (neighbourhoods: number[], codes = [10, 24], named = [101]) =>
	sharePicture(
		unpack(sample),
		named,
		{
			title: 'T',
			count: '1',
			unit: 'street',
			km: '1 km',
			percent: '1%',
			address: 'geo-games.test',
			dir: 'ltr',
			english: true,
			neighbourhoods,
			beaches: { named: codes.length, total: 27, codes }
		},
		tokens,
		waters,
		'',
		areas
	);

const fills = (svg: string, color: string) => svg.split(`fill="${color}"`).length - 1;

test('a plate wakes only the whole neighbourhoods: their land, then their parks, under the water', () => {
	const svg = drawn([16]);
	expect(fills(svg, tokens.awake)).toBe(1);
	expect(fills(svg, tokens.awakePark)).toBe(1);
	expect(svg.indexOf(tokens.awake)).toBeLessThan(svg.indexOf(tokens.awakePark));
	expect(svg.indexOf(tokens.awakePark)).toBeLessThan(svg.lastIndexOf(`fill="${tokens.water}"/>`));
	expect(fills(drawn([]), tokens.awake)).toBe(0);
});

const pieces = (svg: string, color: string) =>
	[...svg.matchAll(new RegExp(`<path d="([^"]*)" fill="${color}"/>`, 'gu'))].flatMap(([, d = '']) =>
		d.split('M').slice(1)
	).length;

test('a beach and a port wake with their neighbourhood, named or not, and with no other', () => {
	const shore = [tokens.awakeSand, tokens.awakeShore];
	expect(shore.map((color) => pieces(drawn([16]), color))).toEqual([1, 2]);
	expect(shore.map((color) => pieces(drawn([20]), color))).toEqual([0, 0]);
	expect(drawn([16], [24])).not.toBe(drawn([16], []));
});

test('an awake neighbourhood shows the shore before any beach is named', () => {
	expect(fills(drawn([16], []), tokens.awakeSand)).toBe(1);
	expect(fills(drawn([16], []), tokens.shore)).toBe(1);
	expect(fills(drawn([], []), tokens.sand)).toBe(0);
});

const breaks = (named: number[]) =>
	[...drawn([], [4], named).matchAll(/ stroke="([^"]*)" stroke-width="([^"]*)"/gu)]
		.filter(([, color]) => color === tokens.paper)
		.map(([, , thickness]) => Number(thickness));

test('the paper break between two beaches gets thinner together with the ink', () => {
	const everyStreet = unpack(sample).streets.map(({ code }) => code);
	expect(breaks([101])).toEqual([5.4, 5.4]);
	expect(Math.max(...breaks(everyStreet))).toBeLessThan(5.4);
});
