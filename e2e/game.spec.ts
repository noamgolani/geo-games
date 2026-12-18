import { expect, test } from '@playwright/test';

test('naming a street raises the count', async ({ page }) => {
	await page.goto('/');
	const box = page.getByLabel('Street name');
	const count = page.getByRole('status');
	await expect(count).toHaveText('Streets found: 0', { useInnerText: true });
	await box.fill('דיזנגוף');
	await box.press('Enter');
	await expect(count).toHaveText('Streets found: 1', { useInnerText: true });
	await box.fill('אין רחוב כזה');
	await box.press('Enter');
	await expect(count).toHaveText('Streets found: 1', { useInnerText: true });
});

test.describe('a Hebrew browser', () => {
	test.use({ locale: 'he-IL' });

	test('opens in Hebrew, and switching language keeps the count', async ({ page }) => {
		await page.goto('/');
		const html = page.locator('html');
		const body = page.locator('body');
		const count = page.getByRole('status');
		await expect(html).toHaveAttribute('lang', 'he');
		await expect(body).toHaveAttribute('dir', 'rtl');
		await expect(count).toHaveText('רחובות שנמצאו: 0', { useInnerText: true });
		await page.getByLabel('שם רחוב').fill('דיזנגוף');
		await page.getByLabel('שם רחוב').press('Enter');
		await expect(count).toHaveText('רחובות שנמצאו: 1', { useInnerText: true });
		await page.getByRole('button', { name: 'English' }).click();
		await expect(count).toHaveText('Streets found: 1', { useInnerText: true });
		await expect(html).toHaveAttribute('lang', 'en');
		await expect(body).toHaveAttribute('dir', 'ltr');
		await page.getByRole('button', { name: 'Got it' }).click();
		await expect(page.getByRole('button', { name: 'Got it' })).toBeHidden();
		await page.reload();
		await expect(html).toHaveAttribute('lang', 'en');
		await expect(page.getByLabel('Street name')).toBeVisible();
		await expect(page.getByRole('button', { name: 'Got it' })).toBeHidden();
	});
});
