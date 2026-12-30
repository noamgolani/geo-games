import { expect, type Page, test } from '@playwright/test';
import { areasReady, awake, lookAt, redrawn, settled, stampsOn } from './map';
import { openWith, streets, streetsOf } from './neighbourhoods';
import { mapMatches } from './play';

type Box = Parameters<typeof lookAt>[1];

const codesOf = (names: string[]) =>
	names.map((name) => {
		const found = streets.find(({ he }) => he === name);
		if (!found) throw new Error(`No street is called ${name}`);
		return found.code;
	});

const open = async (page: Page, named: number[], view: Box, woken: number[] = []) => {
	await openWith(page, named);
	await areasReady(page);
	await lookAt(page, view);
	await settled(page);
	await expect.poll(() => awake(page, woken)).toEqual(woken);
	await redrawn(page);
};

test.describe('mock-up: named boulevards with a green edge', () => {
	test.use({ deviceScaleFactor: 3 });

	const central = codesOf([
		'רוטשילד',
		'בן ציון',
		'תרס"ט',
		'ח"ן',
		'מלכי ישראל',
		'מסריק',
		'דוד המלך',
		'בן גוריון',
		'נורדאו',
		'שאול המלך',
		'דיזנגוף',
		'אבן גבירול',
		'אלנבי',
		'בן יהודה'
	]);

	test('several boulevards among ordinary named streets', async ({ page }) => {
		await open(page, central, [34.766, 32.062, 34.794, 32.094]);
		await mapMatches(page, 'mockup-boulevards-several.png', 'device');
	});

	test('boulevards close up, from Rothschild to Ben Gurion', async ({ page }) => {
		await open(page, central, [34.772, 32.067, 34.787, 32.083]);
		await mapMatches(page, 'mockup-boulevards-close.png', 'device');
	});

	test('boulevards beside a woken park and in a woken neighbourhood', async ({ page }) => {
		await open(page, streetsOf([13, 30]), [34.767, 32.086, 34.793, 32.105], [13, 30]);
		await mapMatches(page, 'mockup-boulevards-woken.png', 'device');
	});
});

const longNames = [30, 31, 33, 34, 35];

for (const { locale, name, picture } of [
	{ locale: 'he-IL', name: 'הצפון הישן', picture: 'mockup-short-names.png' },
	{ locale: 'en-US', name: 'Old North', picture: 'mockup-short-names-english.png' }
])
	test.describe(`mock-up: short names on the map, ${locale}`, () => {
		test.use({ locale, deviceScaleFactor: 3 });

		test('the old and the new north, all five parts awake', async ({ page }) => {
			await open(page, streetsOf(longNames), [34.762, 32.07, 34.802, 32.104], longNames);
			await expect.poll(() => stampsOn(page)).toContain(name);
			await mapMatches(page, picture, 'device');
		});
	});
