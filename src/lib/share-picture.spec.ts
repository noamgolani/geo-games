import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { type PlaceFile, unpackPlaces } from './places';
import sample from './sample-streets.json';
import { altOf, type PlateText, sharePicture } from './share-picture';
import { unpack } from './streets';
import type { PictureTokens } from './tokens';

const file = unpack(sample);
const codes = file.streets.map((street) => street.code);
const tokens: PictureTokens = {
	paper: '#ebe4d3',
	unnamed: '#87817a',
	named: '#1d1c19',
	ink: '#1d1c19',
	muted: '#5c574d',
	water: '#94bbd0',
	wash: '#c3d2d9',
	park: '#c4d3aa',
	sand: '#e0b866',
	shore: '#c4beb2',
	awake: '#fbeecb',
	awakePark: '#a9cc7e',
	awakeSand: '#e1b700',
	awakeShore: '#cfa98a',
	display: "'Frank Ruhl Libre', georgia, serif",
	text: "'Rehov Sans', 'IBM Plex Sans Hebrew', system-ui, sans-serif"
};
const hebrew: PlateText = {
	title: 'תל אביב בעל פה',
	count: '12',
	unit: 'רחובות',
	km: '27.8 ק״מ',
	percent: '3.7% מהעיר',
	address: 'geo-games.pages.dev',
	dir: 'rtl',
	english: false
};
const english: PlateText = { ...hebrew, dir: 'ltr', english: true, unit: 'streets' };
const waters = unpackPlaces(
	JSON.parse(readFileSync(new URL('../../static/places.json', import.meta.url), 'utf8'))
);
const strokes = (svg: string) =>
	[...svg.matchAll(/<path d="([^"]*)" fill="none" stroke="([^"]*)" stroke-width="([^"]*)"/gu)].map(
		(match) => ({ width: Number(match[3]), moves: (match[1] ?? '').split('M').length - 1 })
	);

const lineCount = (named: number[]) =>
	file.streets
		.filter((street) => named.includes(street.code))
		.reduce((sum, street) => sum + street.lines.length, 0);

const inked = (svg: string) => {
	const [, d = ''] =
		/<path d="([^"]*)" fill="none" stroke="#1d1c19" stroke-width="9"/u.exec(svg) ?? [];
	const points = d
		.split(/[ML]/u)
		.slice(1)
		.map((point) => point.split(' ').map(Number));
	const xs = points.map(([x = 0]) => x);
	const ys = points.map(([, y = 0]) => y);
	return {
		left: Math.min(...xs),
		right: Math.max(...xs),
		top: Math.min(...ys),
		bottom: Math.max(...ys)
	};
};

const city = unpack(
	JSON.parse(readFileSync(new URL('../../static/streets.json', import.meta.url), 'utf8'))
);

const all = city.streets.flatMap((street) => street.lines.flat());
const ends = (values: number[]) => {
	const sorted = values.toSorted((a, b) => a - b);
	return [sorted.at(0), sorted.at(-1)];
};
const edges = { lon: ends(all.map(([lon]) => lon)), lat: ends(all.map(([, lat]) => lat)) };
const corners = city.streets.filter((street) =>
	street.lines.flat().some(([lon, lat]) => edges.lon.includes(lon) || edges.lat.includes(lat))
);

test('one named street is inked at 9 px above the 0.6 px pencil', () => {
	const svg = sharePicture(file, [101], hebrew, tokens, undefined, '');
	expect(strokes(svg)).toEqual([
		{ width: 0.6, moves: lineCount(codes) - lineCount([101]) },
		{ width: 9, moves: lineCount([101]) }
	]);
});

test('the ink thins as more streets are named, and stays heavier than the coast at the whole city', () => {
	const width = (count: number) => {
		const named = city.streets.slice(0, count).map((street) => street.code);
		return strokes(sharePicture(city, named, hebrew, tokens, undefined, '')).at(-1)?.width;
	};
	expect([3, 30, 300, city.streets.length].map((count) => width(count))).toEqual([8, 6, 4, 2.2]);
});

test('the map closes in on the named streets, three times at most, and keeps them inside its frame', () => {
	const named = (he: string) =>
		city.streets.filter((street) => street.he === he).map((street) => street.code);
	const dizengoff = inked(sharePicture(city, named('דיזנגוף'), hebrew, tokens, undefined, ''));
	expect(dizengoff.bottom - dizengoff.top).toBeGreaterThan(400);
	for (const street of city.streets) {
		const { left, right, top, bottom } = inked(
			sharePicture(
				{ ...city, streets: [...corners, street] },
				[street.code],
				hebrew,
				tokens,
				undefined,
				''
			)
		);
		expect(Math.min(left, top)).toBeGreaterThanOrEqual(64);
		expect(right).toBeLessThanOrEqual(1016);
		expect(bottom).toBeLessThanOrEqual(1046);
	}
});

test('an empty progress draws only pencil', () => {
	expect(strokes(sharePicture(file, [], hebrew, tokens, undefined, ''))).toEqual([
		{ width: 0.6, moves: lineCount(codes) }
	]);
});

test('the text and the embedded fonts are escaped or passed through as given', () => {
	const svg = sharePicture(
		file,
		[],
		{ ...hebrew, title: '<b>"A" & B</b>', address: 'a.dev/?x=<y>' },
		tokens,
		undefined,
		'@font-face{font-family:X}'
	);
	expect(svg).toContain('&#60;b&#62;&#34;A&#34;');
	expect(svg).toContain('a.dev/?x=&#60;y&#62;');
	expect(svg).not.toContain('<b>');
	expect(svg).toContain('<style>@font-face{font-family:X}</style>');
});

test('the count sits at the inline start of the caption in both directions', () => {
	expect(sharePicture(file, [], hebrew, tokens, undefined, '')).toContain(
		'<text x="1020" y="1214" font-size="144"'
	);
	expect(sharePicture(file, [], english, tokens, undefined, '')).toContain(
		'<text x="60" y="1214" font-size="144"'
	);
});

test('the sea is hatched when the place file is there and left out when it is not', () => {
	const svg = sharePicture(file, [], hebrew, tokens, waters, '');
	expect(svg.indexOf('fill="#c3d2d9"')).toBeGreaterThan(0);
	expect(svg.indexOf('fill="#c3d2d9"')).toBeLessThan(svg.indexOf('fill="url(#hatch)"'));
	const bare = sharePicture(file, [], hebrew, tokens, undefined, '');
	expect(bare).not.toContain('fill="url(#hatch)"');
	expect(bare).not.toContain('fill="#c3d2d9"');
});

test('the rivers are filled water with no bank line', () => {
	const svg = sharePicture(file, [], hebrew, tokens, waters, '');
	expect(svg).toMatch(/<path d="M[^"]+" fill="#94bbd0"\/>/u);
	expect(svg).not.toContain('stroke="#94bbd0"');
});

const park: PlaceFile['features'][number] = {
	type: 'Feature',
	properties: { kind: 'park' },
	geometry: {
		type: 'MultiPolygon',
		coordinates: [
			[
				[
					[34.77, 32.07],
					[34.78, 32.07],
					[34.78, 32.08],
					[34.77, 32.07]
				]
			]
		]
	}
};

test('a park is a green wash under the water and the streets, and nothing when the file has none', () => {
	const green = /<path d="M[^"]+" fill="#c4d3aa"/u;
	const svg = sharePicture(
		file,
		[],
		hebrew,
		tokens,
		{
			...waters,
			features: [...waters.features.filter(({ properties }) => properties.kind !== 'park'), park]
		},
		''
	);
	expect(svg).toMatch(green);
	expect(svg.search(green)).toBeLessThan(svg.lastIndexOf('fill="#94bbd0"'));
	expect(svg.search(green)).toBeLessThan(svg.indexOf('stroke="#87817a"'));
	expect(sharePicture(file, [], hebrew, tokens, undefined, '')).not.toMatch(green);
});

test('a plate with a named beach shows the sand under the coast and one count line, in its language', () => {
	const beaches = { named: 3, total: 27, codes: [4, 10, 2] };
	const svg = sharePicture(file, [], { ...hebrew, beaches }, tokens, waters, '');
	expect(svg.indexOf('fill="#e0b866"')).toBeGreaterThan(svg.lastIndexOf('fill="#94bbd0"'));
	expect(svg.indexOf('fill="#e0b866"')).toBeLessThan(
		svg.indexOf('stroke="#1d1c19" stroke-width="1.5"')
	);
	expect(svg).toContain('x="60" y="1278" font-size="26"');
	expect(svg).toContain('>קו החוף: 3 מתוך 27</text>');
	const other = sharePicture(file, [], { ...english, beaches }, tokens, waters, '');
	expect(other).toContain('x="1020" y="1278" font-size="26"');
	expect(other).toContain('>Shore: 3 of 27</text>');
});

test('the alternative text says what the plate says, and leaves out what is not reached', () => {
	expect(altOf(hebrew)).toBe('12 רחובות · 27.8 ק״מ · 3.7% מהעיר');
	const beaches = { named: 3, total: 27, codes: [4, 10, 24] };
	expect(altOf({ ...english, neighbourhoods: [16, 20], beaches })).toBe(
		'12 streets · 27.8 ק״מ · 3.7% מהעיר · 2 whole neighbourhoods · Shore: 3 of 27'
	);
});

const withBeaches = (named: number[]) => {
	const beaches = { named: named.length, total: 27, codes: named };
	return sharePicture(file, [101], { ...hebrew, beaches }, tokens, waters, '');
};

test('a plate inks the edge of the named beaches under the sand, so half the width of a named street shows outside it', () => {
	const svg = withBeaches([4, 10]);
	const [beach, street] = strokes(svg).filter(({ width }) => width === 9);
	expect(beach?.moves).toBe(4);
	expect(street?.moves).toBe(lineCount([101]));
	const ink = svg.indexOf('stroke="#1d1c19" stroke-width="9"');
	expect(ink).toBeGreaterThan(0);
	expect(ink).toBeLessThan(svg.indexOf('fill="#e0b866"'));
	expect(ink).toBeLessThan(svg.indexOf('stroke="#1d1c19" stroke-width="1.5"'));
	expect(withBeaches([4])).not.toBe(withBeaches([10]));
});

const filled = (svg: string, color: string) =>
	[...svg.matchAll(new RegExp(`<path d="([^"]*)" fill="${color}"/>`, 'gu'))].map(
		([, d = '']) => d.split('M').length - 1
	);

const inkedEdges = (svg: string) => strokes(svg).find(({ width }) => width === 9)?.moves;

test('a plate shows a port in light grey, and keeps the grey inside the same ink edge as a beach once named', () => {
	const unnamed = withBeaches([4]);
	const both = withBeaches([4, 24]);
	expect(filled(unnamed, '#c4beb2')).toEqual([7]);
	expect(filled(both, '#c4beb2')).toEqual([7]);
	expect([unnamed, both].map((svg) => inkedEdges(svg))).toEqual([2, 3]);
});

test('a plate breaks the shore in the paper colour wherever two places touch, and cuts the coast only beside a named one', () => {
	const svg = withBeaches([4]);
	const breaks = [
		...svg.matchAll(/<path d="([^"]*)" fill="none" stroke="#ebe4d3" stroke-width="5.4"/gu)
	];
	expect(breaks.map(([, d = '']) => d.split('M').length - 1)).toEqual([26, 2]);
	const parts = ['"#1d1c19" stroke-width="9"', '"#c4beb2"', '"#ebe4d3" s', 'stroke-width="1.5"'];
	const order = [...parts.map((part) => svg.indexOf(part)), svg.lastIndexOf('"#ebe4d3" s')];
	expect(order[0]).toBeGreaterThan(0);
	expect(order).toEqual(order.toSorted((a, b) => a - b));
});

test('a plate with no named beach is the plate as it was', () => {
	const plain = sharePicture(file, [101], hebrew, tokens, waters, '');
	const none = { ...hebrew, beaches: { named: 0, total: 27, codes: [] } };
	expect(sharePicture(file, [101], none, tokens, waters, '')).toBe(plain);
	expect(plain).not.toContain('#e0b866');
});

test('a plate says how many neighbourhoods are whole, and without any is the plate as it was', () => {
	const plain = sharePicture(file, [101], hebrew, tokens, waters, '');
	expect(sharePicture(file, [101], { ...hebrew, neighbourhoods: [] }, tokens, waters, '')).toBe(
		plain
	);
	const one = sharePicture(file, [101], { ...hebrew, neighbourhoods: [16] }, tokens, waters, '');
	expect(one).toContain('>שכונה שלמה אחת</text>');
	expect(one).toContain('y="1296" font-size="26"');
	const many = sharePicture(
		file,
		[101],
		{ ...english, neighbourhoods: Array.from({ length: 17 }, (_, index) => index) },
		tokens,
		waters,
		''
	);
	expect(many).toContain('>17 whole neighbourhoods</text>');
});

const draw = () => sharePicture(file, [102, 104], english, tokens, waters, '');

test('the same input draws the same picture', () => {
	expect(draw()).toBe(draw());
});
