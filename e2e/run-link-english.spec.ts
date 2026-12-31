import { expect, test } from '@playwright/test';
import { guessStreet, matchesPicture, settled } from './play';

test.use({ locale: 'en-US', viewport: { width: 360, height: 640 } });

test.beforeEach(async ({ page }) => {
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await page.route('**/streets.*.json', (route) =>
		route.fulfill({ path: 'src/lib/sample-streets.json' })
	);
	await page.goto('/');
	await settled(page);
	await guessStreet(page, 'אבן גבירול');
});

test('the sending view in English', async ({ page }) => {
	await page.getByRole('button', { name: 'Share' }).click();
	await page.getByRole('button', { name: 'Move to another device' }).click();
	await expect(page.getByRole('dialog', { name: 'Move to another device' })).toBeVisible();
	await matchesPicture(page, 'move-sending-english.png');
});

test('the question in English when the device already has a run', async ({ page }) => {
	await page.evaluate(() => {
		location.hash = '#run=1J9WA';
	});
	await expect(page.getByRole('dialog', { name: 'This device already has a game' })).toBeVisible();
	await matchesPicture(page, 'move-question-english.png');
});
