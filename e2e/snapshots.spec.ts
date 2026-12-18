import { expect, test as base, type Page } from '@playwright/test';
import { dragBy, settled as settledCamera, zoomAllTheWay } from './map';

const test = base.extend<{ sampleStreets: boolean }>({ sampleStreets: [true, { option: true }] });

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

const mapMatches = async (page: Page, name: string) => {
	await settled(page);
	await expect(page.locator('.map')).toHaveScreenshot(name);
};

const reveal = async (page: Page) => {
	await page.getByRole('button', { name: 'הצגת כל הרחובות' }).click();
	await page.getByRole('button', { name: 'להציג ולסיים' }).click();
	await expect(page.locator('p.ended')).toBeFocused();
};

test.beforeEach(async ({ page, sampleStreets }) => {
	await page.emulateMedia({ reducedMotion: 'reduce' });
	if (sampleStreets)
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

const shareMatchesPicture = async (page: Page, name: string, picture: string) => {
	await page.getByRole('button', { name }).click();
	const dialog = page.getByRole('dialog');
	await expect(dialog.getByRole('img')).toHaveJSProperty('complete', true);
	await page.evaluate(async () => {
		await document.fonts.ready;
	});
	await expect(dialog).toHaveScreenshot(picture);
};

test('the share fallback', async ({ page }) => {
	await guessStreet(page, 'דיזנגוף');
	await shareMatchesPicture(page, 'שיתוף', 'share-fallback.png');
});

const atMinimumZoom = async (page: Page, name: string) => {
	await zoomAllTheWay(page, 'out');
	await dragBy(page, 0.4);
	await matchesPicture(page, name);
};

test('the map at its minimum zoom, after trying to pan away', async ({ page }) => {
	await atMinimumZoom(page, 'minimum-zoom.png');
});

test.describe('a phone in landscape', () => {
	test.use({ viewport: { width: 915, height: 412 } });

	test('the map at its minimum zoom, after trying to pan away', async ({ page }) => {
		await atMinimumZoom(page, 'minimum-zoom-landscape.png');
	});
});

test.describe('an English browser', () => {
	test.use({ locale: 'en-US' });

	test('the share fallback in English', async ({ page }) => {
		await guessStreet(page, 'דיזנגוף');
		await shareMatchesPicture(page, 'Share', 'share-fallback-english.png');
	});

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

test.describe('the city and its border', () => {
	test('the whole city: the city, the land outside it and the sea', async ({ page }) => {
		await page.route('**/streets.json', (route) => route.continue());
		await page.reload();
		await expect(page.locator('.map')).toHaveAttribute('aria-busy', 'false');
		await page.getByRole('button', { name: 'הבנתי' }).click();
		await matchesPicture(page, 'whole-city.png');
	});

	test('the border where it leaves the coast at Tel Baruch', async ({ page }) => {
		await page.route('**/streets.json', (route) =>
			route.fulfill({ path: 'e2e/tel-baruch-streets.json' })
		);
		await page.reload();
		await expect(page.locator('.map')).toHaveAttribute('aria-busy', 'false');
		await page.getByRole('button', { name: 'הבנתי' }).click();
		await matchesPicture(page, 'border-at-the-coast.png');
	});
});

const noteDismissed = {
	cookies: [],
	origins: [
		{ origin: 'http://localhost:4173', localStorage: [{ name: 'note', value: 'dismissed' }] }
	]
};

test.describe('the real city', () => {
	test.use({ sampleStreets: false, storageState: noteDismissed });

	test('the whole city', async ({ page }) => {
		await mapMatches(page, 'city.png');
		await reveal(page);
		await mapMatches(page, 'city-revealed.png');
	});

	test.describe('close up at a phone pixel density', () => {
		test.use({ deviceScaleFactor: 3 });

		test('the coast and Kikar HaMedina', async ({ page }) => {
			await guessStreet(page, 'הרברט סמואל');
			await expect(page.getByRole('status')).toContainText(' 1 מתוך ');
			await mapMatches(page, 'coast.png');
			await guessStreet(page, 'המדינה');
			await expect(page.getByRole('status')).toContainText(' 2 מתוך ');
			await mapMatches(page, 'kikar-hamedina.png');
			await reveal(page);
			await mapMatches(page, 'kikar-hamedina-revealed.png');
		});

		test('Kikar Bergner, a small roundabout', async ({ page }) => {
			await guessStreet(page, 'ברגנר יוסל');
			await expect(page.getByRole('status')).toContainText(' 1 מתוך ');
			await mapMatches(page, 'kikar-bergner.png');
		});

		test('Chel HaShiryon, cut at the city edge', async ({ page }) => {
			await guessStreet(page, 'חיל השריון');
			await expect(page.getByRole('status')).toContainText(' 1 מתוך ');
			await mapMatches(page, 'chel-hashiryon.png');
		});

		test('the marina without its hairline piers', async ({ page }) => {
			await guessStreet(page, 'נמיר- אתרים');
			await expect(page.getByRole('status')).toContainText(' 1 מתוך ');
			await page.locator('.map canvas').press('ArrowLeft');
			await page.locator('.map canvas').press('ArrowLeft');
			await settledCamera(page);
			await mapMatches(page, 'marina.png');
		});
	});
});
