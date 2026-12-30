import { expect, test } from '@playwright/test';
import { bounds } from '../src/lib/limits';
import { areasReady, newNamesOn, redrawn, settled as settledCamera, topOnMap } from './map';
import { openWith, streets, streetsOf } from './neighbourhoods';
import { guessStreet, matchesPicture, openKeyboard } from './play';

const without = (codes: number[], guess: string) =>
	(codes.length > 0 ? streetsOf(codes) : streets.map(({ code }) => code)).filter(
		(code) => code !== streets.find(({ he }) => he === guess)?.code
	);

for (const { title, locale, codes, guess, says, left, picture } of [
	{
		title: 'one neighbourhood, while typing',
		locale: 'he-IL',
		codes: [16],
		guess: 'קדש ברנע',
		says: 'מעוז אביב',
		left: 350,
		picture: 'neighbourhood-complete-typing.png'
	},
	{
		title: 'the longest name, while typing',
		locale: 'en-US',
		codes: [48],
		guess: 'וכטנגוב',
		says: 'Academic College of Tel Aviv-Yaffo and Dakar',
		left: 350,
		picture: 'neighbourhood-complete-typing-english.png'
	},
	{
		title: '17 neighbourhoods, while typing',
		locale: 'he-IL',
		codes: [],
		guess: 'נתיבי איילון',
		says: '17 שכונות הושלמו',
		left: 350,
		picture: 'neighbourhoods-complete-typing.png'
	},
	{
		title: 'one neighbourhood, with the keyboard closed',
		locale: 'he-IL',
		codes: [16],
		guess: 'קדש ברנע',
		says: 'מעוז אביב',
		left: 0,
		picture: 'neighbourhood-complete-small-phone.png'
	}
])
	test.describe(`the sign on a small phone: ${title}`, () => {
		test.use({ locale, viewport: { width: 360, height: 640 } });

		test('the street just named is under the sign, not behind it', async ({ page }) => {
			await openWith(page, without(codes, guess));
			await expect(page.locator('.reached')).toBeVisible();
			await areasReady(page);
			if (left > 0) await openKeyboard(page, left);
			await guessStreet(page, guess);
			await settledCamera(page);
			const plaque = page.locator('.plaque');
			await expect(plaque.locator('.plaque-name')).toHaveText(says);
			const sign = await plaque.boundingBox();
			const whole = plaque.locator('p:not(:has(bdi))');
			const count = await whole.boundingBox();
			expect((count?.y ?? NaN) + (count?.height ?? NaN)).toBeLessThanOrEqual(
				(sign?.y ?? NaN) + (sign?.height ?? NaN)
			);
			expect(await whole.evaluate((p) => p.scrollWidth - p.clientWidth)).toBeLessThanOrEqual(0);
			const map = await page.locator('.map').boundingBox();
			const [, , , north] = bounds(streets.find(({ he }) => he === guess)?.lines ?? []);
			expect((map?.y ?? NaN) + (await topOnMap(page, north))).toBeGreaterThan(
				(sign?.y ?? NaN) + (sign?.height ?? NaN)
			);
			if (left > 0) expect(sign?.height).toBeLessThan(40);
			await redrawn(page);
			if (codes.length > 0) expect(await newNamesOn(page)).toEqual([guess]);
			await matchesPicture(page, picture);
		});
	});

test('a street too short for its name has it level beside it when it completes a neighbourhood', async ({
	page
}) => {
	await openWith(page, without([29], 'פלומר'));
	await expect(page.locator('.reached')).toBeVisible();
	await areasReady(page);
	await guessStreet(page, 'פלומר');
	await settledCamera(page);
	await redrawn(page);
	expect(await newNamesOn(page)).toEqual(['פלומר']);
	await matchesPicture(page, 'neighbourhood-complete-tiny-street.png');
});
