import { expect, test } from '@playwright/test';
import { guessStreet, settled } from './play';

for (const { what, name } of [
	{ what: 'street', name: 'דיזנגוף' },
	{ what: 'beach', name: 'חוף גורדון' }
])
	test(`sharing and starting over wait for the first name, here a ${what}`, async ({ page }) => {
		await page.goto('/');
		await settled(page);
		const share = page.getByRole('button', { name: 'שיתוף' });
		const startOver = page.getByRole('button', { name: 'התחלה מחדש' });
		await expect(share).toBeDisabled();
		await expect(startOver).toBeDisabled();
		await guessStreet(page, 'אין רחוב כזה');
		await expect(share).toBeDisabled();
		await guessStreet(page, name);
		await expect(share).toBeEnabled();
		await page.reload();
		await expect(share).toBeEnabled();
		await startOver.click();
		await page.getByRole('button', { name: 'למחוק ולהתחיל' }).click();
		await expect(share).toBeDisabled();
		await expect(startOver).toBeDisabled();
		await expect(page.getByRole('textbox')).toBeFocused();
	});

test('each mode offers them for its own run', async ({ page }) => {
	await page.goto('/');
	await settled(page);
	const share = page.getByRole('button', { name: 'שיתוף' });
	const mode = page.getByRole('checkbox', { name: 'מצב קשה' });
	await guessStreet(page, 'דיזנגוף');
	await mode.check();
	await expect(share).toBeDisabled();
	await mode.uncheck();
	await expect(share).toBeEnabled();
});
