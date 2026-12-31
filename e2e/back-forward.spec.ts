import { expect, test } from '@playwright/test';
import { guessStreet, settled } from './play';

test('a page from the back/forward cache does not bring a cleared run back', async ({ page }) => {
	await page.goto('/');
	await settled(page);
	const score = page.getByRole('status');
	await guessStreet(page, 'דיזנגוף');
	await expect(score).toContainText(' 1 מתוך ');
	await page.evaluate(() => {
		localStorage.setItem('geo-games:progress', '{"named":[],"beaches":[]}');
		dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
	});
	await expect(score).toContainText(' 0 מתוך ');
	await guessStreet(page, 'אלנבי');
	await expect(score).toContainText(' 1 מתוך ');
	await page.reload();
	await expect(score).toContainText(' 1 מתוך ');
});
