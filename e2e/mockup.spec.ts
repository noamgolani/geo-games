import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { beachesIn } from '../src/lib/beaches';
import { areasReady, redrawn, settled as settledCamera } from './map';
import { openWith, streets } from './neighbourhoods';
import { guessStreet, matchesPicture } from './play';

const last = 'נתיבי איילון';
const others = streets.filter(({ he }) => he !== last).map(({ code }) => code);
const shore = beachesIn(JSON.parse(readFileSync('static/places.json', 'utf8'))).map(
	({ code }) => code
);

for (const { locale, city, count, suffix } of [
	{ locale: 'he-IL', city: 'תל אביב-יפו', count: 'כל 2,472 השמות נמצאו', suffix: '' },
	{
		locale: 'en-US',
		city: 'Tel Aviv-Yafo',
		count: 'All 2,472 names found',
		suffix: '-english'
	}
])
	for (const [width, height] of [
		[360, 640],
		[412, 839]
	] as const)
		test.describe(`mock-up: the whole city is named, ${width} px, ${locale}`, () => {
			test.use({ locale, viewport: { width, height } });

			test('one plate for the whole city, with and without a button', async ({ page }) => {
				await page.addInitScript(
					(progress) => {
						localStorage.setItem('mode', 'normal');
						localStorage.setItem('geo-games:progress', progress);
					},
					JSON.stringify({ named: others, beaches: shore })
				);
				await openWith(page, others);
				await expect(page.locator('.reached')).toBeVisible();
				await areasReady(page);
				await guessStreet(page, last);
				await settledCamera(page);
				const plate = page.locator('.plaque');
				await expect(plate).toContainText(city);
				await expect(plate).toContainText(count);
				await expect(page.getByRole('textbox')).not.toBeFocused();
				await redrawn(page);
				await matchesPicture(page, `mockup-a-button-${width}${suffix}.png`);
				await plate.getByRole('button').evaluate((button) => button.remove());
				await matchesPicture(page, `mockup-b-no-button-${width}${suffix}.png`);
			});
		});
