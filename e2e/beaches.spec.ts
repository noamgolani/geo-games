import { expect, test } from '@playwright/test';
import { beachLabels, lookAt, settled as settledCamera } from './map';
import { guessStreet, mapMatches, reveal, settled } from './play';

test.use({ deviceScaleFactor: 3 });

test.beforeEach(async ({ page }) => {
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await page.addInitScript(() => localStorage.setItem('note', 'dismissed'));
	await page.goto('/');
	await settled(page);
});

test('the whole coast with its 13 beaches still to be named', async ({ page }) => {
	await lookAt(page, [34.742, 32.034, 34.795, 32.148]);
	await settledCamera(page);
	await mapMatches(page, 'beaches-unnamed.png', 'device');
});

test('Gordon beach named beside two that are not, then the reveal', async ({ page }) => {
	const beside: [number, number, number, number] = [34.759, 32.0765, 34.771, 32.0845];
	await guessStreet(page, 'חוף גורדון');
	await lookAt(page, beside);
	await settledCamera(page);
	await expect.poll(() => beachLabels(page)).toContain('גורדון');
	await mapMatches(page, 'beach-named.png', 'device');
	await reveal(page);
	await lookAt(page, beside);
	await settledCamera(page);
	await expect.poll(() => beachLabels(page)).toContain('פרישמן');
	await mapMatches(page, 'beaches-revealed.png', 'device');
});
