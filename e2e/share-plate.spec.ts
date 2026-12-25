import { expect, test } from '@playwright/test';
import type { StreetFile } from '../src/lib/streets';
import { guessStreet, settled, shareMatchesPicture } from './play';

for (const { count, picture } of [
	{ count: 3, picture: 'share-fallback-three.png' },
	{ count: 300, picture: 'share-fallback-three-hundred.png' }
])
	test(`the share plate of the real city with ${count} streets named`, async ({ page }) => {
		await page.emulateMedia({ reducedMotion: 'reduce' });
		await page.goto('/');
		await page.evaluate(async (longest) => {
			const { streets }: StreetFile = await (await fetch('/streets.json')).json();
			const named = streets
				.toSorted((a, b) => b.km - a.km || a.code - b.code)
				.slice(20, 20 + longest)
				.map((street) => street.code);
			localStorage.setItem('geo-games:progress', JSON.stringify({ named, ended: false }));
		}, count);
		await page.reload();
		await settled(page);
		await expect(page.getByRole('status')).toContainText(` ${count} מתוך `);
		await shareMatchesPicture(page, 'שיתוף', picture);
	});

test('the share plate with a street and a beach named', async ({ page }) => {
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await page.goto('/');
	await settled(page);
	await guessStreet(page, 'דיזנגוף');
	await guessStreet(page, 'חוף גורדון');
	await shareMatchesPicture(page, 'שיתוף', 'share-fallback-beaches.png');
});
