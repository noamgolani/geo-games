import { expect, test } from 'vitest';
import { lineReader, unpack } from './streets';

const packed = {
	totalKm: 1.5,
	streetCount: 2,
	codes: '1)',
	he: 'יפו,2;שתיים',
	en: 'Jaffa,',
	metres: '~u.~u$',
	lines: "%'",
	points: "&''",
	steps: "v~yxz`xx~vvZ#7$wz-7#}uz'~uu$#~uu.",
	rest: '5545'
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

test('a line keeps the pace of its last step, and a drawn curve has a sixth decimal', () => {
	const lineOf = lineReader('~uuuy`~uuuwZ~.##~.}B}.##', '5561');
	expect([3, -2].map((count) => lineOf(count))).toStrictEqual([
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
