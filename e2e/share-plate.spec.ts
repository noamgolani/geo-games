import { expect, test } from '@playwright/test';
import type { StreetFile } from '../src/lib/streets';
import { settled, shareMatchesPicture } from './play';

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
				.filter((street) => !street.unscored)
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
