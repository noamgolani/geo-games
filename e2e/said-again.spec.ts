import { expect, test } from '@playwright/test';
import { guessStreet, settled } from './play';

test.beforeEach(async ({ page }) => {
	await page.addInitScript(() => localStorage.setItem('note', 'dismissed'));
	await page.goto('/');
	await settled(page);
});

test('a second name that does not touch is said again to a screen reader', async ({ page }) => {
	await page.getByRole('checkbox', { name: 'מצב קשה' }).check();
	await guessStreet(page, 'דיזנגוף');
	await guessStreet(page, 'אלנבי');
	const line = page.getByText('השם נכון, אבל הרחוב עוד לא נוגע');
	const first = await line.elementHandle();
	await guessStreet(page, 'הרצל');
	await expect.poll(() => first?.evaluate((shown) => shown.isConnected)).toBe(false);
	await expect(line).toBeVisible();
});

test('a name that is already named is said again to a screen reader', async ({ page }) => {
	await guessStreet(page, 'דיזנגוף');
	await guessStreet(page, 'דיזנגוף');
	const line = page.getByText('כבר מצאתם את');
	const first = await line.elementHandle();
	await guessStreet(page, 'דיזנגוף');
	await expect.poll(() => first?.evaluate((shown) => shown.isConnected)).toBe(false);
	await expect(line).toBeVisible();
});

test('a second copy of the share text is said again to a screen reader', async ({
	context,
	page
}) => {
	await context.grantPermissions(['clipboard-read', 'clipboard-write']);
	await guessStreet(page, 'דיזנגוף');
	await page.getByRole('button', { name: 'שיתוף' }).click();
	const dialog = page.getByRole('dialog', { name: 'שיתוף' });
	const copy = dialog.getByRole('button', { name: 'העתקת הטקסט' });
	const line = dialog.locator('.copied');
	await copy.click();
	await expect(line).toHaveText('הטקסט הועתק');
	await line.evaluate((shown) => {
		new MutationObserver(() => {
			shown.dataset.said = `${shown.dataset.said ?? ''}|${shown.textContent}`;
		}).observe(shown, { childList: true, characterData: true, subtree: true });
	});
	await copy.click();
	await expect(line).toHaveAttribute('data-said', '||הטקסט הועתק');
});
