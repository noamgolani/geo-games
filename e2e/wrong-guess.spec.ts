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

test('starting over empties the box of a wrong word', async ({ page }) => {
	const box = page.getByRole('textbox');
	await guessStreet(page, 'דיזנגוף');
	await guessStreet(page, 'אין רחוב כזה');
	await expect(box).toHaveValue('אין רחוב כזה');
	await page.getByRole('button', { name: 'התחלה מחדש' }).click();
	await page.getByRole('button', { name: 'למחוק ולהתחיל' }).click();
	await expect(page.getByRole('status')).toContainText(' 0 מתוך ');
	await expect(box).toHaveValue('');
	await expect(box).toBeFocused();
});

test('switching the mode empties the box of a wrong word, and leaves the focus on the switch', async ({
	page
}) => {
	const box = page.getByRole('textbox');
	const mode = page.getByRole('checkbox', { name: 'מצב קשה' });
	await guessStreet(page, 'אין רחוב כזה');
	await expect(box).toHaveValue('אין רחוב כזה');
	await mode.check();
	await expect(box).toHaveValue('');
	await expect(mode).toBeFocused();
	await guessStreet(page, 'אין רחוב כזה');
	await expect(box).toHaveValue('אין רחוב כזה');
	await mode.uncheck();
	await expect(box).toHaveValue('');
});
