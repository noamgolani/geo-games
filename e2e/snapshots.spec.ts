import { expect, test as base, type Page } from '@playwright/test';

const test = base.extend<{ sampleStreets: boolean }>({ sampleStreets: [true, { option: true }] });

const settled = async (page: Page) => {
	const fonts = await page.evaluate(async () => {
		const faces = await Promise.all([...document.fonts].map((face) => face.load()));
		await document.fonts.ready;
		return faces.map((face) => `${face.family} ${face.weight} ${face.status}`);
	});
	expect(fonts.length).toBeGreaterThan(0);
	expect(fonts.filter((face) => !face.endsWith('loaded'))).toEqual([]);
	await page.locator('.map').evaluate(
		(map) =>
			new Promise<void>((done) => {
				let last = '';
				let still = 0;
				const look = () => {
					const box = map.getBoundingClientRect();
					const size = `${box.width}x${box.height}`;
					still = size === last ? still + 1 : 0;
					last = size;
					if (still === 2) done();
					else requestAnimationFrame(look);
				};
				requestAnimationFrame(look);
			})
	);
	await expect(page.locator('.map')).toHaveAttribute('aria-busy', 'false');
};

const guessStreet = async (page: Page, name: string) => {
	await settled(page);
	await page.getByRole('textbox').fill(name);
	await page.getByRole('textbox').press('Enter');
};

const matchesPicture = async (page: Page, name: string) => {
	await settled(page);
	await expect(page).toHaveScreenshot(name);
};

const mapMatches = async (page: Page, name: string) => {
	await settled(page);
	await expect(page.locator('.map')).toHaveScreenshot(name);
};

const confirm = async (page: Page, button: string, yes: string) => {
	await settled(page);
	await page.getByRole('button', { name: button }).click();
	await page.getByRole('button', { name: yes }).click();
	await expect(page.getByRole('dialog')).toBeHidden();
};

test.beforeEach(async ({ page, sampleStreets }) => {
	await page.emulateMedia({ reducedMotion: 'reduce' });
	if (sampleStreets)
		await page.route('**/streets.json', (route) =>
			route.fulfill({ path: 'src/lib/sample-streets.json' })
		);
	await page.goto('/');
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
		await guessStreet(page, 'דיזנגוף');
		await guessStreet(page, 'אבן גבירול');
		await guessStreet(page, 'נתיבי איילון');
		await guessStreet(page, 'הרברט סמואל');
		await guessStreet(page, 'המדינה');
		await expect(page.getByRole('status')).toContainText(' 5 מתוך ');
		await page.reload();
		await mapMatches(page, 'city-named.png');
		await confirm(page, 'הצגת כל הרחובות', 'להציג ולסיים');
		await mapMatches(page, 'city-revealed.png');
	});

	test.describe('close up at a phone pixel density', () => {
		test.use({ deviceScaleFactor: 3 });

		test('Kikar HaMedina close up', async ({ page }) => {
			await guessStreet(page, 'המדינה');
			await confirm(page, 'התחלה מחדש', 'למחוק ולהתחיל');
			await mapMatches(page, 'kikar-hamedina.png');
			await guessStreet(page, 'המדינה');
			await expect(page.getByRole('status')).toContainText(' 1 מתוך ');
			await mapMatches(page, 'kikar-hamedina-named.png');
			await confirm(page, 'הצגת כל הרחובות', 'להציג ולסיים');
			await mapMatches(page, 'kikar-hamedina-revealed.png');
		});

		test('the coast close up', async ({ page }) => {
			await guessStreet(page, 'הרברט סמואל');
			await confirm(page, 'התחלה מחדש', 'למחוק ולהתחיל');
			await mapMatches(page, 'coast.png');
			await guessStreet(page, 'הרברט סמואל');
			await expect(page.getByRole('status')).toContainText(' 1 מתוך ');
			await mapMatches(page, 'coast-named.png');
		});
	});
});
