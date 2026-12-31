import { readFileSync } from 'node:fs';
import { expect, type Page } from '@playwright/test';
import { redrawn } from './map';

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

export const openKeyboard = async (page: Page, left?: number) => {
	await page.getByRole('textbox').focus();
	const { width, height } = page.viewportSize() ?? { width: 0, height: 0 };
	await page.setViewportSize({ width, height: left ?? Math.round(height * 0.55) });
	await expect(page.locator('footer')).toBeHidden();
};

export const coverWithKeyboard = async (page: Page, height: number, pageTop = 0) => {
	await page.getByRole('textbox').focus();
	await page.evaluate(
		(seen) => {
			if (!visualViewport) return;
			for (const [name, value] of Object.entries(seen))
				Object.defineProperty(visualViewport, name, { configurable: true, value });
			visualViewport.dispatchEvent(new Event(seen.pageTop ? 'scroll' : 'resize'));
		},
		{ height, pageTop }
	);
	await expect(page.locator('footer')).toBeHidden();
};

export const separateBoxes = (page: Page) =>
	page.locator('.here, .note').evaluateAll((boxes) => {
		for (const box of boxes) if (box instanceof HTMLElement) box.style.willChange = 'opacity';
	});

export const matchesPicture = async (page: Page, name: string) => {
	await separateBoxes(page);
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

export const mapMatches = async (page: Page, name: string, scale: 'css' | 'device' = 'css') => {
	await settled(page);
	await page.locator('.here').evaluate((button) => {
		button.style.visibility = 'hidden';
	});
	await expect(page.locator('.map')).toHaveScreenshot(name, { scale });
};

const openShare = async (page: Page, name: string) => {
	await page.getByRole('button', { name }).click();
	const dialog = page.getByRole('dialog');
	await expect(dialog.getByRole('img')).toHaveJSProperty('complete', true);
	return dialog;
};

export const shareScreenMatches = async (page: Page, name: string, picture: string) => {
	await guessStreet(page, 'דיזנגוף');
	await openShare(page, name);
	await matchesPicture(page, picture);
};

export const shareMatchesPicture = async (page: Page, name: string, picture: string) => {
	const dialog = await openShare(page, name);
	await page.evaluate(async () => {
		await document.fonts.ready;
	});
	await expect(dialog).toHaveScreenshot(picture);
	const [download] = await Promise.all([
		page.waitForEvent('download'),
		dialog.locator('a[download]').click()
	]);
	expect(readFileSync(await download.path())).toMatchSnapshot(
		picture.replace('share-fallback', 'share-picture')
	);
};

export const failingShare = async (page: Page, share: string, line: string, name: string) => {
	await guessStreet(page, 'דיזנגוף');
	await page.evaluate(() => {
		OffscreenCanvas.prototype.convertToBlob = () => Promise.reject(new Error('no picture'));
	});
	const button = page.getByRole('button', { name: share });
	await button.click();
	await expect(page.getByText(line)).toBeVisible();
	await expect(button).toHaveAttribute('aria-busy', 'false');
	await expect(page.getByRole('dialog')).toBeHidden();
	await redrawn(page);
	await matchesPicture(page, name);
};
