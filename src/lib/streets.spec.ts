import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { linesOf, numbers, type PackedStreets, unpack } from './streets';

const packed = {
	totalKm: 1.5,
	streetCount: 2,
	codes: '1)7',
	he: 'יפו,2;שתיים',
	en: 'Jaffa,',
	metres: '~u.~u$~u8',
	lines: "%')",
	points: "&'''",
	steps: "v~yxz`xx~vvZ#7$wz-7#}uz'~uu$#~uu.~uuu}x'",
	rest: '#66'
};

test('a packed file unpacks to its streets, with every point where it was', () => {
	expect(unpack(packed)).toStrictEqual({
		totalKm: 1.5,
		streetCount: 2,
		streets: [
			{
				code: 7,
				he: 'יפו',
				en: ['Jaffa'],
				km: 1,
				lines: [
					[
						[34.767_41, 32.059_62],
						[34.767_409, 32.059_72]
					]
				]
			},
			{
				code: 10,
				he: '2',
				heAlt: ['שתיים'],
				en: [],
				km: 0.5,
				lines: [
					[
						[34.7674, 32.05],
						[34.7675, 32.05]
					],
					[
						[34.7, 32.1],
						[34.7, 32.2]
					]
				]
			}
		]
	});
});

test('the columns of a packed file are read by name, in any order', () => {
	const { totalKm, streetCount, codes, he, en, metres, lines, points, steps, rest } = packed;
	const turned = { rest, steps, points, lines, metres, en, he, codes, streetCount, totalKm };
	expect(unpack(turned)).toStrictEqual(unpack(packed));
});

test('a line keeps the pace of its last step, and a drawn curve has a sixth decimal', () => {
	expect(linesOf([3, -2], numbers("~uuuy`~uuuwZ~.##~.}B}.##~u}~zx'"), [0, 6])).toStrictEqual([
		[
			[34.7, 32.1],
			[34.701, 32.1],
			[34.702, 32.101]
		],
		[
			[34.7, 32.1],
			[34.700_001, 32.099_996]
		]
	]);
});

const city: PackedStreets = JSON.parse(readFileSync('static/streets.json', 'utf8'));

test('a file cut in the middle, or empty, is refused', () => {
	const text = JSON.stringify(city);
	expect(() => JSON.parse(text.slice(0, text.length / 2))).toThrow(SyntaxError);
	expect(() => JSON.parse('')).toThrow(SyntaxError);
	expect(() => unpack(JSON.parse('{}'))).toThrow('damaged');
	expect(() => unpack({ ...city, he: '', en: '' })).toThrow('damaged');
});

test.each(['codes', 'he', 'en', 'metres', 'lines', 'points', 'steps', 'rest'] as const)(
	'a file whose %s are cut in the middle is refused',
	(field) => {
		const cut = city[field].slice(0, city[field].length / 2);
		expect(() => unpack({ ...city, [field]: cut })).toThrow('damaged');
		expect(() => unpack({ ...city, [field]: '' })).toThrow('damaged');
	}
);

test.each(['codes', 'metres', 'lines', 'points', 'steps', 'rest'] as const)(
	'a file with one wrong number in its %s is refused',
	(field) => {
		const middle = Math.floor(city[field].length / 2);
		for (const wrong of ['#', '~', '~~~~~~~~~~~~#']) {
			const text = city[field].slice(0, middle) + wrong + city[field].slice(middle + 1);
			expect(() => unpack({ ...city, [field]: text })).toThrow('damaged');
		}
	}
);

test('a file with wrong totals is refused', () => {
	expect(() => unpack({ ...city, totalKm: city.totalKm + 1 })).toThrow('damaged');
	expect(() => unpack({ ...city, streetCount: city.streetCount - 1 })).toThrow('damaged');
});

test('a point count larger than the file is refused before anything is drawn', () => {
	for (const count of [3, -3, 1e9, Infinity, Number.NaN])
		expect(() => linesOf([count], [0, 0, 1, 1])).toThrow('damaged');
});
