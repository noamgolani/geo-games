import { expect, test } from 'vitest';
import { unpack } from './streets';

const packed = {
	totalKm: 1.5,
	streetCount: 2,
	codeSteps: [7, 3],
	he: ['יפו', '2'],
	heAlt: { 10: ['שתיים'] },
	en: [['Jaffa'], []],
	type: ['דרך', 'רחוב'],
	km: [1, 0.5],
	steps: [
		[[34_767_410, 32_059_620, -1, 100]],
		[
			[-9, -9720, 100, 0],
			[-67_500, 50_000, 0, 100_000]
		]
	]
};

test('a packed file unpacks to its streets, with whole-number steps added up', () => {
	expect(unpack(packed)).toStrictEqual({
		totalKm: 1.5,
		streetCount: 2,
		streets: [
			{
				code: 7,
				he: 'יפו',
				en: ['Jaffa'],
				type: 'דרך',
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
				type: 'רחוב',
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
