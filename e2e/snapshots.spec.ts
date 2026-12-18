import { expect, test, type Page } from '@playwright/test';

const settled = async (page: Page) => {
	await page.evaluate(async () => {
		await Promise.all([...document.fonts].map((face) => face.load()));
		await new Promise<void>((resolve) => {
			requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
		});
	});
	await expect(page.locator('.map')).toHaveAttribute('aria-busy', 'false');
};

const guessStreet = async (page: Page, name: string) => {
	await page.getByRole('textbox').fill(name);
	await page.getByRole('textbox').press('Enter');
	await settled(page);
};

const many =
	'דיזנגוף,בן יהודה,אבן גבירול,אלנבי,רוטשילד,355,ז\'בוטינסקי,רמב"ם,בגין,נתיבי איילון,קהילת ונציה,בן גוריון';

const nameAll = async (page: Page, names: string) => {
	await names
		.split(',')
		.reduce((guessed, name) => guessed.then(() => guessStreet(page, name)), Promise.resolve());
	await page.getByRole('textbox').blur();
};

const openKeyboard = async (page: Page) => {
	await page.getByRole('textbox').focus();
	const { width, height } = page.viewportSize() ?? { width: 0, height: 0 };
	await page.setViewportSize({ width, height: Math.round(height * 0.55) });
	await expect(page.locator('footer')).toBeHidden();
};

const matchesPicture = async (page: Page, name: string) => {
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

test.beforeEach(async ({ page }) => {
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await page.route('**/streets.json', (route) =>
		route.fulfill({ path: 'src/lib/sample-streets.json' })
	);
	await page.goto('/');
	await expect(page.locator('.map')).toHaveAttribute('aria-busy', 'false');
	await settled(page);
});

test('first visit', async ({ page }) => {
	await matchesPicture(page, 'first-visit.png');
});

test('after a correct guess', async ({ page }) => {
	await guessStreet(page, 'דיזנגוף');
	await expect(page.getByRole('status')).toHaveText('2.3 ק״מ, 12.9% מהעיר, 1 מתוך 15 רחובות');
	await page.waitForTimeout(2500);
	await matchesPicture(page, 'correct-guess.png');
});

test('after a wrong guess', async ({ page }) => {
	await guessStreet(page, 'אין רחוב כזה');
	await expect(page.getByText('אין רחוב בשם הזה')).toBeVisible();
	await expect(page.getByLabel('שם רחוב')).toHaveValue('');
	await matchesPicture(page, 'wrong-guess.png');
});

test('named streets with their names on the map', async ({ page }) => {
	await guessStreet(page, 'דיזנגוף');
	await guessStreet(page, 'אבן גבירול');
	await expect(page.getByRole('status')).toHaveText('5.1 ק״מ, 29.2% מהעיר, 2 מתוך 15 רחובות');
	await page.waitForTimeout(2500);
	await matchesPicture(page, 'street-names.png');
});

test('asking before showing all streets', async ({ page }) => {
	await guessStreet(page, 'דיזנגוף');
	await page.getByRole('button', { name: 'הצגת כל הרחובות' }).click();
	await expect(page.getByRole('dialog')).toBeVisible();
	await matchesPicture(page, 'reveal-question.png');
});

test('asking before starting over', async ({ page }) => {
	await guessStreet(page, 'דיזנגוף');
	await page.getByRole('button', { name: 'התחלה מחדש' }).click();
	await expect(page.getByRole('dialog')).toBeVisible();
	await matchesPicture(page, 'start-over-question.png');
});

test('after showing all streets', async ({ page }) => {
	await guessStreet(page, 'דיזנגוף');
	await page.getByRole('button', { name: 'הצגת כל הרחובות' }).click();
	await page.getByRole('button', { name: 'להציג ולסיים' }).click();
	await expect(page.locator('p.ended')).toBeFocused();
	await matchesPicture(page, 'ended.png');
});

test('a street name with brackets reads the right way round', async ({ page }) => {
	await guessStreet(page, 'שטרן אברהם (יאיר)');
	await expect(page.getByText('שטרן אברהם (יאיר)').first()).toBeVisible();
	await matchesPicture(page, 'bracketed-name.png');
});

test('after the how to play note is dismissed', async ({ page }) => {
	await page.getByRole('button', { name: 'הבנתי' }).click();
	await expect(page.getByRole('button', { name: 'הבנתי' })).toBeHidden();
	await matchesPicture(page, 'note-dismissed.png');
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

test.describe('an English browser', () => {
	test.use({ locale: 'en-US' });

	test('first visit in English', async ({ page }) => {
		await expect(page.getByRole('heading')).toHaveText('Tel Aviv by heart');
		await matchesPicture(page, 'first-visit-english.png');
	});

	test('after a correct English guess', async ({ page }) => {
		await guessStreet(page, 'Dizengoff');
		await expect(page.getByRole('status')).toHaveText('2.3 km, 12.9% of the city, 1 of 15 streets');
		await page.waitForTimeout(2500);
		await matchesPicture(page, 'english-guess.png');
	});

	test('asking before showing all streets in English', async ({ page }) => {
		await guessStreet(page, 'דיזנגוף');
		await page.getByRole('button', { name: 'Show all streets' }).click();
		await expect(page.getByRole('dialog')).toBeVisible();
		await matchesPicture(page, 'reveal-question-english.png');
	});

	test('asking before starting over in English', async ({ page }) => {
		await guessStreet(page, 'דיזנגוף');
		await page.getByRole('button', { name: 'Start over' }).click();
		await expect(page.getByRole('dialog')).toBeVisible();
		await matchesPicture(page, 'start-over-question-english.png');
	});

	test('after showing all streets in English', async ({ page }) => {
		await guessStreet(page, 'דיזנגוף');
		await page.getByRole('button', { name: 'Show all streets' }).click();
		await page.getByRole('button', { name: 'Show and end' }).click();
		await expect(page.locator('p.ended')).toBeFocused();
		await matchesPicture(page, 'ended-english.png');
	});
});

test.describe('an English browser at play', () => {
	test.use({ locale: 'en-US' });

	test('after a correct guess in English', async ({ page }) => {
		await guessStreet(page, 'דיזנגוף');
		await expect(page.getByRole('status')).toHaveText('2.3 km, 12.9% of the city, 1 of 15 streets');
		await matchesPicture(page, 'correct-guess-english.png');
	});

	test('after many correct guesses in English', async ({ page }) => {
		await page.getByRole('button', { name: 'Got it' }).click();
		await nameAll(page, many);
		await expect(page.getByRole('status')).toHaveText(
			'16.3 km, 91.5% of the city, 12 of 15 streets'
		);
		await matchesPicture(page, 'many-named-english.png');
	});

	test('after a wrong guess in English', async ({ page }) => {
		await guessStreet(page, 'Via Dolorosa');
		await expect(page.getByText('No street by that name')).toBeVisible();
		await expect(page.getByLabel('Street name')).toHaveValue('');
		await matchesPicture(page, 'wrong-guess-english.png');
	});

	test('after the how to play note is dismissed in English', async ({ page }) => {
		await page.getByRole('button', { name: 'Got it' }).click();
		await expect(page.getByRole('button', { name: 'Got it' })).toBeHidden();
		await matchesPicture(page, 'note-dismissed-english.png');
	});

	test('while the keyboard is open in English', async ({ page }) => {
		await page.getByRole('button', { name: 'Got it' }).click();
		await guessStreet(page, 'דיזנגוף');
		await openKeyboard(page);
		await matchesPicture(page, 'keyboard-open-english.png');
	});
});

test.describe('places on the map', () => {
	const gated = [
		{
			id: 'square-on-dizengoff',
			he: 'כיכר לדוגמה',
			en: 'Sample square',
			lon: 34.776,
			lat: 32.0853,
			respectful: false,
			labelGate: [101],
			near: [101]
		}
	];

	test.beforeEach(async ({ page }) => {
		await page.route('**/landmarks.json', (route) => route.fulfill({ json: gated }));
		await page.reload();
		await expect(page.locator('.map')).toHaveAttribute('aria-busy', 'false');
		await page.getByRole('button', { name: 'הבנתי' }).click();
	});

	test('a gated label waits for its street', async ({ page }) => {
		await matchesPicture(page, 'gated-label-before.png');
		await guessStreet(page, 'דיזנגוף');
		await page.waitForTimeout(2500);
		await matchesPicture(page, 'gated-label-after.png');
	});
});
