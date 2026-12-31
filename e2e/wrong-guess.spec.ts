import { expect, test } from '@playwright/test';
import { guessStreet, settled } from './play';

test.beforeEach(async ({ page }) => {
	await page.addInitScript(() => localStorage.setItem('note', 'dismissed'));
	await page.goto('/');
	await settled(page);
});

for (const hard of [false, true])
	test(`a wrong word stays selected, so the next one is typed over it${hard ? ', in hard mode' : ''}`, async ({
		page
	}) => {
		const box = page.getByRole('textbox');
		await page.getByRole('checkbox', { name: 'מצב קשה' }).setChecked(hard);
		await guessStreet(page, 'דיזנגופ');
		await expect(page.locator('form.missed')).toBeVisible();
		await expect(box).toHaveValue('דיזנגופ');
		await expect(box).toBeFocused();
		await page.keyboard.type('דיזנגוף');
		await expect(box).toHaveValue('דיזנגוף');
		await expect(page.locator('form.missed')).toHaveCount(0);
		await page.keyboard.press('Enter');
		await expect(page.getByRole('status')).toContainText(' 1 מתוך ');
		await expect(box).toHaveValue('');
	});

test('a near miss is corrected without typing it again', async ({ page }) => {
	await guessStreet(page, 'דיזנגופ');
	await page.keyboard.press('End');
	await page.keyboard.press('Backspace');
	await page.keyboard.type('ף');
	await page.keyboard.press('Enter');
	await expect(page.getByRole('status')).toContainText(' 1 מתוך ');
});

test('the same wrong word sent again is said again to a screen reader', async ({ page }) => {
	await guessStreet(page, 'אין רחוב כזה');
	const line = page.getByText('אין רחוב, חוף או נמל בשם הזה');
	const first = await line.elementHandle();
	await page.keyboard.press('Enter');
	await expect.poll(() => first?.evaluate((shown) => shown.isConnected)).toBe(false);
	await expect(line).toBeVisible();
});
