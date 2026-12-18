import { expect, type Page } from '@playwright/test';

export const settled = async (page: Page) => {
	await page.evaluate(async () => {
		await Promise.all([...document.fonts].map((face) => face.load()));
		await new Promise<void>((resolve) => {
			requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
		});
	});
	await expect(page.locator('.map')).toHaveAttribute('aria-busy', 'false', { timeout: 15_000 });
};

export const guessStreet = async (page: Page, name: string) => {
	await page.getByRole('textbox').fill(name);
	await page.getByRole('textbox').press('Enter');
	await settled(page);
};

export const many =
	'דיזנגוף,בן יהודה,אבן גבירול,אלנבי,רוטשילד,355,ז\'בוטינסקי,רמב"ם,בגין,נתיבי איילון,קהילת ונציה,בן גוריון';

export const nameAll = async (page: Page, names: string) => {
	await names
		.split(',')
		.reduce((guessed, name) => guessed.then(() => guessStreet(page, name)), Promise.resolve());
	await page.getByRole('textbox').blur();
};

export const openKeyboard = async (page: Page) => {
	await page.getByRole('textbox').focus();
	const { width, height } = page.viewportSize() ?? { width: 0, height: 0 };
	await page.setViewportSize({ width, height: Math.round(height * 0.55) });
	await expect(page.locator('footer')).toBeHidden();
};

export const matchesPicture = async (page: Page, name: string) => {
	await settled(page);
	const fonts = await page.evaluate(async () => {
		const faces = await Promise.all([...document.fonts].map((face) => face.load()));
		await document.fonts.ready;
		return faces.map((face) => `${face.family} ${face.weight} ${face.status}`);
	});
	expect(fonts.length).toBeGreaterThan(0);
	expect(fonts.filter((face) => !face.endsWith('loaded'))).toEqual([]);
	await expect(page).toHaveScreenshot(name);
};
