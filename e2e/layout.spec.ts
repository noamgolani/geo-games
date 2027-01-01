import { readFileSync } from 'node:fs';
import { expect, type Page, test } from '@playwright/test';
import { en, he as hebrew } from '../src/lib/later-strings';
import { bounds } from '../src/lib/limits';
import { unpack } from '../src/lib/streets';
import { camera, expectInside, settled as settledCamera, topOnMap } from './map';
import {
	coverWithKeyboard,
	guessStreet,
	many,
	matchesPicture,
	nameAll,
	openKeyboard,
	settled,
	shareScreenMatches
} from './play';

test.beforeEach(async ({ page }) => {
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await page.route('**/streets.*.json', (route) =>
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
	await settledCamera(page);
	await allInView(page, 'דיזנגוף');
	const { streets } = unpack(JSON.parse(readFileSync('src/lib/sample-streets.json', 'utf8')));
	const [, south] = bounds(streets.find(({ he }) => he === 'דיזנגוף')?.lines ?? []);
	expect(await topOnMap(page, south)).toBeLessThan((await boxOf(page, '.here')).top);
	await matchesPicture(page, 'keyboard-open.png');
});

const allInView = async (page: Page, name: string) => {
	const { streets } = unpack(JSON.parse(readFileSync('src/lib/sample-streets.json', 'utf8')));
	const street = streets.find(({ he }) => he === name);
	expectInside(bounds(street?.lines ?? []), (await camera(page)).view);
};

const boxOf = async (page: Page, selector: string) => {
	const box = await page.locator(selector).boundingBox();
	return { top: box?.y ?? NaN, bottom: (box?.y ?? NaN) + (box?.height ?? NaN), ...box };
};

for (const { locale, dismiss, share, suffix } of [
	{ locale: 'he-IL', dismiss: 'הבנתי', share: 'שיתוף', suffix: '' },
	{ locale: 'en-US', dismiss: 'Got it', share: 'Share', suffix: '-english' }
]) {
	test.describe(`a keyboard that covers the page, as on an iPhone, in ${locale}`, () => {
		test.use({ locale, viewport: { width: 390, height: 844 } });

		test('the text box sits on the keyboard, under the named street', async ({ page }) => {
			await page.getByRole('button', { name: dismiss }).click();
			await coverWithKeyboard(page, 504);
			await guessStreet(page, 'אבן גבירול');
			const [map, box] = [await boxOf(page, '.map'), await boxOf(page, '#guess')];
			expect(map.top).toBe(0);
			expect(box.top).toBeGreaterThan(map.bottom);
			expect(box.bottom).toBeCloseTo(500, 0);
			expect(box.height).toBeGreaterThanOrEqual(44);
			await allInView(page, 'אבן גבירול');
			await matchesPicture(page, `keyboard-covers${suffix}.png`);
		});
	});

	test.describe(`a small phone in ${locale}`, () => {
		test.use({ locale, viewport: { width: 360, height: 640 } });

		for (const left of [350, 168])
			test(`a street is shown with ${left} px above the keyboard`, async ({ page }) => {
				await page.getByRole('button', { name: dismiss }).click();
				await openKeyboard(page, left);
				await guessStreet(page, 'אבן גבירול');
				await allInView(page, 'אבן גבירול');
				expect((await camera(page)).zoom).toBeGreaterThan(9);
				if (left === 350) await matchesPicture(page, `keyboard-small-phone${suffix}.png`);
			});

		test('a wrong guess while typing', async ({ page }) => {
			await page.getByRole('button', { name: dismiss }).click();
			await openKeyboard(page, 350);
			await guessStreet(page, 'Via Dolorosa');
			await expect(page.getByRole('textbox')).toHaveValue('Via Dolorosa');
			await matchesPicture(page, `keyboard-wrong-guess${suffix}.png`);
		});

		test('the share window on a small phone', async ({ page }) => {
			await shareScreenMatches(page, share, `share-small-phone${suffix}.png`);
		});
	});
}

test.describe('tapping the text box', () => {
	test.use({ viewport: { width: 390, height: 844 } });

	test('it moves only once the keyboard is open, keeps the focus, and goes back after', async ({
		page
	}) => {
		const rest = await boxOf(page, '#guess');
		await page.getByRole('textbox').tap();
		await expect(page.getByRole('textbox')).toBeFocused();
		expect(await boxOf(page, '#guess')).toEqual(rest);
		await coverWithKeyboard(page, 504);
		const open = await boxOf(page, '#guess');
		expect(open.top).toBeGreaterThan(rest.bottom);
		await expect(page.getByRole('textbox')).toBeFocused();
		await page.keyboard.type('Dizengoff');
		await page.getByRole('textbox').tap();
		await page.keyboard.press('Enter');
		await expect(page.getByRole('status')).toContainText(' 1 מתוך ');
		await expect(page.getByRole('textbox')).toBeFocused();

		await coverWithKeyboard(page, 504, 90);
		expect((await boxOf(page, '#guess')).top).toBeCloseTo(open.top + 90, 0);

		await page.evaluate(() => {
			if (!visualViewport) return;
			Object.defineProperty(visualViewport, 'height', { configurable: true, value: 844 });
			visualViewport.dispatchEvent(new Event('resize'));
		});
		await expect(page.locator('footer')).toBeVisible();
		expect(await boxOf(page, '#guess')).toEqual(rest);
	});
});

const landscape = { width: 915, height: 412 };
const shareFits = async (page: Page, words: typeof en, picture: string) => {
	const dialog = page.getByRole('dialog');
	const hidden = () => dialog.evaluate((box) => box.scrollHeight - box.clientHeight);
	expect(await hidden()).toBe(0);
	await dialog.locator('.actions button').last().click();
	await page.evaluate(() => {
		Object.defineProperty(navigator, 'canShare', { value: () => true });
		navigator.clipboard.writeText = () => Promise.resolve();
	});
	await page.locator('footer .primary').click();
	await expect(dialog.locator('.actions > *')).toHaveCount(4);
	expect(await hidden()).toBe(0);

	const longest = words.share_text(612.3, 99.9, 1288, 'https://geo-games.pages.dev', true, 27);
	await dialog.locator('.text').evaluate((text, message) => {
		text.textContent = message;
	}, longest);
	const fitsAt = async (size: typeof landscape) => {
		await page.setViewportSize(size);
		await expect(dialog.locator('.text')).toHaveText(longest);
		expect(await hidden()).toBe(0);
		await expect(dialog.getByRole('button', { name: words.move })).toBeInViewport({ ratio: 1 });
	};
	await fitsAt(landscape);
	await fitsAt({ width: 740, height: 340 });
	await fitsAt({ width: 568, height: 320 });
	await dialog.getByRole('button', { name: words.copy_text }).click();
	await expect(dialog.locator('.copied')).toHaveText(words.copied);
	const [line, text] = [await boxOf(page, '.copied'), await boxOf(page, '.text')];
	expect(line.top - text.bottom).toBeCloseTo(4, 0);
	expect(await hidden()).toBe(0);
	expect(await boxOf(page, 'dialog[open]')).toMatchObject({ x: 0, width: 568 });
	await expect(dialog.locator('.actions a')).toHaveCSS('flex-grow', '1');
	await matchesPicture(page, picture);
};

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

	test('the share window in landscape', async ({ page }) => {
		await shareScreenMatches(page, 'שיתוף', 'landscape-share.png');
		await shareFits(page, hebrew, 'landscape-share-longest.png');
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

	test('the share window in landscape in English', async ({ page }) => {
		await shareScreenMatches(page, 'Share', 'landscape-share-english.png');
		await shareFits(page, en, 'landscape-share-longest-english.png');
	});
});

test.describe('a desktop window', () => {
	test.use({ viewport: { width: 1280, height: 800 }, isMobile: false, hasTouch: false });

	test('after a correct guess on a desktop', async ({ page }) => {
		await guessStreet(page, 'דיזנגוף');
		await matchesPicture(page, 'desktop.png');
	});

	test('the share window on a desktop', async ({ page }) => {
		await shareScreenMatches(page, 'שיתוף', 'desktop-share.png');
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

	test('the share window on a desktop in English', async ({ page }) => {
		await shareScreenMatches(page, 'Share', 'desktop-share-english.png');
	});
});

for (const locale of ['he-IL', 'en-US']) {
	test.describe(`the bottom bar in ${locale}`, () => {
		test.use({ locale });

		for (const [width, height] of [
			[360, 640],
			[412, 823],
			[700, 1000],
			[915, 412],
			[1280, 800]
		]) {
			test(`keeps its height before the data line arrives, at ${width} wide`, async ({ page }) => {
				await page.setViewportSize({ width, height });
				const bars = await page.locator('footer').evaluate((bar) => {
					const tall = () => bar.getBoundingClientRect().height;
					const now = tall();
					bar.style.minBlockSize = '0';
					const free = tall();
					bar.style.minBlockSize = '';
					bar.querySelector('small')?.remove();
					return { now, free, early: tall() };
				});
				expect(bars.now).toBe(bars.free);
				expect(bars.now - bars.early).toBeLessThan(1);
			});
		}
	});
}
