import { readFileSync } from 'node:fs';
import { expect, type Page, test } from '@playwright/test';
import { bounds } from '../src/lib/limits';
import { unpack } from '../src/lib/streets';
import { camera, expectInside } from './map';
import {
	coverWithKeyboard,
	guessStreet,
	many,
	matchesPicture,
	nameAll,
	openKeyboard,
	settled
} from './play';

test.beforeEach(async ({ page }) => {
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await page.route('**/streets.json', (route) =>
		route.fulfill({ path: 'src/lib/sample-streets.json' })
	);
	await page.goto('/');
	await expect(page.locator('.map')).toHaveAttribute('aria-busy', 'false', { timeout: 15_000 });
	await settled(page);
});

test('after many correct guesses', async ({ page }) => {
	await page.getByRole('button', { name: 'הבנתי' }).click();
	await nameAll(page, many);
	await expect(page.getByRole('status')).toHaveText('16.3 ק״מ, 91.5% מהעיר, 12 מתוך 15 רחובות');
	await matchesPicture(page, 'many-named.png');
});

test('while the keyboard is open', async ({ page }) => {
	await page.getByRole('button', { name: 'הבנתי' }).click();
	await guessStreet(page, 'דיזנגוף');
	await openKeyboard(page);
	await matchesPicture(page, 'keyboard-open.png');
});

const allInView = async (page: Page, name: string) => {
	const { streets } = unpack(JSON.parse(readFileSync('src/lib/sample-streets.json', 'utf8')));
	const street = streets.find(({ he }) => he === name);
	expectInside(bounds(street?.lines ?? []), (await camera(page)).view);
};

test.describe('a keyboard that covers the page, as on an iPhone', () => {
	test.use({ viewport: { width: 390, height: 844 } });

	test('the map ends at the keyboard and shows the named street', async ({ page }) => {
		await page.getByRole('button', { name: 'הבנתי' }).click();
		await coverWithKeyboard(page, 504);
		await guessStreet(page, 'אבן גבירול');
		const map = await page.locator('.map').boundingBox();
		expect((map?.y ?? 0) + (map?.height ?? 0)).toBeCloseTo(504, 0);
		await allInView(page, 'אבן גבירול');
		await matchesPicture(page, 'keyboard-covers.png');
	});
});

test.describe('a small phone with a tall keyboard', () => {
	test.use({ viewport: { width: 360, height: 640 } });

	for (const left of [300, 290])
		test(`a street is shown with ${left} px above the keyboard`, async ({ page }) => {
			await page.getByRole('button', { name: 'הבנתי' }).click();
			await openKeyboard(page, left);
			await guessStreet(page, 'אבן גבירול');
			await allInView(page, 'אבן גבירול');
			expect((await camera(page)).zoom).toBeGreaterThan(9);
			await matchesPicture(page, `keyboard-small-phone-${left}.png`);
		});
});

const landscape = { width: 915, height: 412 };
const few = 'דיזנגוף,אלנבי,רוטשילד';

test.describe('a landscape phone', () => {
	test.use({ viewport: landscape });

	test('first visit in landscape', async ({ page }) => {
		await matchesPicture(page, 'landscape-first-visit.png');
	});

	test('after a few correct guesses in landscape', async ({ page }) => {
		await nameAll(page, few);
		await expect(page.getByRole('status')).toContainText('3 מתוך 15 רחובות');
		await matchesPicture(page, 'landscape-few-named.png');
	});
});

test.describe('a landscape phone in English', () => {
	test.use({ locale: 'en-US', viewport: landscape });

	test('first visit in landscape in English', async ({ page }) => {
		await matchesPicture(page, 'landscape-first-visit-english.png');
	});

	test('after a few correct guesses in landscape in English', async ({ page }) => {
		await nameAll(page, few);
		await expect(page.getByRole('status')).toContainText('3 of 15 streets');
		await matchesPicture(page, 'landscape-few-named-english.png');
	});
});

test.describe('a desktop window', () => {
	test.use({ viewport: { width: 1280, height: 800 }, isMobile: false, hasTouch: false });

	test('after a correct guess on a desktop', async ({ page }) => {
		await guessStreet(page, 'דיזנגוף');
		await matchesPicture(page, 'desktop.png');
	});
});

test.describe('a desktop window in English', () => {
	test.use({
		locale: 'en-US',
		viewport: { width: 1280, height: 800 },
		isMobile: false,
		hasTouch: false
	});

	test('after a correct guess on a desktop in English', async ({ page }) => {
		await guessStreet(page, 'דיזנגוף');
		await matchesPicture(page, 'desktop-english.png');
	});
});
