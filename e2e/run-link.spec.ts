import { type BrowserContext, expect, type Page, test } from '@playwright/test';
import { guessStreet, matchesPicture, settled } from './play';

const sample = 'src/lib/sample-streets.json';

const dizengoffLink = 'http://localhost:4173/#run=1J9WA';

const keys = { normal: 'geo-games:progress', hard: 'geo-games:hard-progress' };

const saved = (page: Page) =>
	page.evaluate(
		({ normal, hard }) => [localStorage.getItem(normal), localStorage.getItem(hard)],
		keys
	);

const visit = async (page: Page, address = '/') => {
	await page.goto(address);
	await settled(page);
};

const hardMode = (page: Page) => page.getByRole('checkbox', { name: 'מצב קשה' });

const sendingView = async (page: Page) => {
	await page.getByRole('button', { name: 'שיתוף' }).click();
	await page.getByRole('button', { name: 'העברה למכשיר אחר' }).click();
	const view = page.getByRole('dialog', { name: 'העברה למכשיר אחר' });
	await expect(view).toBeVisible();
	return view;
};

const linkWith = async (page: Page, name: string, hard = false) => {
	await visit(page);
	if (hard) await hardMode(page).check();
	await guessStreet(page, name);
	const view = await sendingView(page);
	await view.getByRole('button', { name: 'העתקת הקישור' }).click();
	await expect(view).toContainText('הקישור הועתק');
	const link = await page.evaluate(() => navigator.clipboard.readText());
	await page.evaluate(() => localStorage.clear());
	await page.goto('about:blank');
	return link;
};

const openHash = (page: Page, hash: string) =>
	page.evaluate((opened) => {
		location.hash = opened;
	}, hash);

const scripts = '**/_app/immutable/**/*.js';

const failedLine = (page: Page) => page.getByRole('button', { name: 'הטעינה נכשלה. נסו שוב' });

const question = (page: Page) => page.getByRole('dialog', { name: 'כבר יש' });

test.beforeEach(async ({ context, page }) => {
	await context.grantPermissions(['clipboard-read', 'clipboard-write']);
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await page.route('**/streets.*.json', (route) => route.fulfill({ path: sample }));
});

test('a link opened on a clean device loads the run and leaves the address bar', async ({
	page
}) => {
	const link = await linkWith(page, 'דיזנגוף');
	expect(link).toBe(dizengoffLink);
	await visit(page, dizengoffLink);
	await expect(page.getByText('המשחק מהקישור נטען')).toBeVisible();
	await expect(page.getByRole('status')).toContainText(' 1 מתוך ');
	await expect(page).toHaveURL('http://localhost:4173/');
	await page.reload();
	await expect(page.getByRole('status')).toContainText(' 1 מתוך ');
	await expect(page.getByText('המשחק מהקישור')).toHaveCount(0);
});

for (const { answer, streets, line } of [
	{ answer: 'לחבר את שני המשחקים', streets: ' 2 מתוך ', line: 'שני המשחקים חוברו' },
	{ answer: 'למחוק ולהחליף', streets: ' 1 מתוך ', line: 'המשחק מהקישור נטען' },
	{ answer: 'ביטול', streets: ' 1 מתוך ', line: '' }
])
	test(`a device with a run is asked first: ${answer}`, async ({ page }) => {
		await visit(page);
		await guessStreet(page, 'אבן גבירול');
		const before = await saved(page);
		await page.goto('about:blank');
		await visit(page, dizengoffLink);
		await expect(question(page)).toBeVisible();
		await expect(question(page).getByRole('button', { name: 'ביטול' })).toBeFocused();
		await expect(page).toHaveURL('http://localhost:4173/');
		expect(await saved(page)).toEqual(before);

		await question(page).getByRole('button', { name: answer }).click();
		await expect(question(page)).toBeHidden();
		await expect(page.getByRole('status')).toContainText(streets);
		if (line === '') expect(await saved(page)).toEqual(before);
		else {
			await expect(page.getByText(line)).toBeVisible();
			expect(await saved(page)).not.toEqual(before);
		}
		const after = await saved(page);
		await page.reload();
		await expect(page.getByRole('status')).toContainText(streets);
		expect(await saved(page)).toEqual(after);
	});

test('a damaged link opened in a running game shows its line and changes nothing', async ({
	page
}) => {
	await visit(page);
	await guessStreet(page, 'אבן גבירול');
	const before = await saved(page);
	const refused = async (hash: string, line: string) => {
		await openHash(page, hash);
		await expect(page.getByText(line)).toBeVisible();
		await expect(page).toHaveURL('http://localhost:4173/');
		expect(await saved(page)).toEqual(before);
	};
	await refused(`${new URL(dizengoffLink).hash}AAAA`, 'הקישור פגום או חלקי. העתיקו אותו שוב');
	await refused('#run=9AAAA', 'הקישור נוצר למפה ישנה יותר');
	await expect(page.getByRole('dialog')).toBeHidden();
	await openHash(page, new URL(dizengoffLink).hash);
	await expect(question(page)).toBeVisible();
	await expect(page).toHaveURL('http://localhost:4173/');
});

test('a link whose script did not load says so, and a tap on the line opens it', async ({
	page
}) => {
	await visit(page);
	await guessStreet(page, 'אבן גבירול');
	const before = await saved(page);
	await page.route(scripts, (route) => route.abort());
	await openHash(page, new URL(dizengoffLink).hash);
	const line = page.getByRole('button', { name: 'לא הצלחנו לפתוח את הקישור. נסו שוב.' });
	await expect(line).toBeVisible();
	await expect(page).toHaveURL(dizengoffLink);
	expect(await saved(page)).toEqual(before);
	await matchesPicture(page, 'move-not-loaded.png');
	await line.press('Enter');
	const strip = page.locator('.strip[tabindex="-1"]');
	await expect(strip).toBeFocused();
	await expect(strip).toHaveCSS('outline-style', 'solid');
	await expect(line).toBeVisible();
	await matchesPicture(page, 'move-not-loaded-focus.png');
	await page.getByRole('textbox').click();
	await strip.click({ position: { x: 20, y: 10 } });
	await expect(page.locator('.strip:focus')).toHaveCSS('outline-style', 'none');
	await page.unroute(scripts);
	await line.click();
	await expect(question(page)).toBeVisible();
	await expect(line).toBeHidden();
	await expect(page).toHaveURL('http://localhost:4173/');
	expect(await saved(page)).toEqual(before);
});

test('an old empty tab shows the saved run when a link adds nothing to it', async ({ page }) => {
	await visit(page);
	await page.evaluate(
		(key) => localStorage.setItem(key, '{"named":[101],"beaches":[]}'),
		keys.normal
	);
	const before = await saved(page);
	await openHash(page, new URL(dizengoffLink).hash);
	await expect(page.getByText('המשחק מהקישור כבר נמצא כאן')).toBeVisible();
	await expect(page.getByRole('status')).toContainText(' 1 מתוך ');
	expect(await saved(page)).toEqual(before);
});

const anotherTab = async (context: BrowserContext) => {
	await context.route('**/streets.*.json', (route) => route.fulfill({ path: sample }));
	const second = await context.newPage();
	await visit(second);
	return second;
};

test('a run cleared in one tab does not come back with the next street in another', async ({
	context,
	page
}) => {
	await visit(page);
	await guessStreet(page, 'דיזנגוף');
	const second = await anotherTab(context);
	await guessStreet(second, 'אבן גבירול');
	const score = page.getByRole('status');
	await expect(score).toContainText(' 2 מתוך ');
	await second.getByRole('button', { name: 'התחלה מחדש' }).click();
	await second.getByRole('button', { name: 'למחוק ולהתחיל' }).click();
	await expect(score).toContainText(' 0 מתוך ');
	await guessStreet(page, 'אלנבי');
	await expect(score).toContainText(' 1 מתוך ');
	await expect(second.getByRole('status')).toContainText(' 1 מתוך ');
	await guessStreet(second, 'אבן גבירול');
	await expect(score).toContainText(' 2 מתוך ');
	await openHash(second, new URL(dizengoffLink).hash);
	await question(second).getByRole('button', { name: 'למחוק ולהחליף' }).click();
	await expect(score).toContainText(' 1 מתוך ');
	await guessStreet(page, 'בן יהודה');
	await expect(score).toContainText(' 2 מתוך ');
	expect(await saved(second)).toEqual(['{"named":[101,102],"beaches":[]}', null]);
});

test('a guess in an old tab keeps the streets another tab saved', async ({ context, page }) => {
	await visit(page);
	await guessStreet(page, 'דיזנגוף');
	const second = await anotherTab(context);
	await guessStreet(second, 'אבן גבירול');
	await expect(second.getByRole('status')).toContainText(' 2 מתוך ');
	await guessStreet(page, 'אלנבי');
	await expect(page.getByRole('status')).toContainText(' 3 מתוך ');
	await second.reload();
	await expect(second.getByRole('status')).toContainText(' 3 מתוך ');
});

test('a link that arrives while the share picture is made keeps its question on top', async ({
	page
}) => {
	await visit(page);
	await guessStreet(page, 'אבן גבירול');
	await page.evaluate(() => {
		const { convertToBlob } = OffscreenCanvas.prototype;
		OffscreenCanvas.prototype.convertToBlob = async function (options) {
			document.documentElement.dataset.drawing = 'true';
			await new Promise((resolve) => {
				addEventListener('drawn', resolve, { once: true });
			});
			return convertToBlob.call(this, options);
		};
	});
	const share = page.getByRole('button', { name: 'שיתוף' });
	await share.click();
	await expect(page.locator('html')).toHaveAttribute('data-drawing', 'true');
	await openHash(page, new URL(dizengoffLink).hash);
	await expect(question(page)).toBeVisible();
	await page.evaluate(() => dispatchEvent(new Event('drawn')));
	await expect(page.locator('footer button[aria-busy="false"]')).toHaveCount(1);
	await expect(page.locator('dialog[open]')).toHaveCount(1);
	await question(page).getByRole('button', { name: 'ביטול' }).click();
	await expect(page.locator('dialog[open]')).toHaveCount(0);
});

test.describe('a small phone in English', () => {
	test.use({ locale: 'en-US', viewport: { width: 360, height: 640 } });

	test('the line for a link that did not open', async ({ page }) => {
		await visit(page);
		await page.route(scripts, (route) => route.abort());
		await openHash(page, new URL(dizengoffLink).hash);
		const line = page.getByRole('button', { name: 'We could not open the link. Try again.' });
		await expect(line).toBeVisible();
		await matchesPicture(page, 'move-not-loaded-english.png');
	});
});

test('moving to another device says so when its script did not load, and a tap tries again', async ({
	page
}) => {
	await visit(page);
	await guessStreet(page, 'דיזנגוף');
	await page.getByRole('button', { name: 'שיתוף' }).click();
	const move = page.getByRole('button', { name: 'העברה למכשיר אחר' });
	await expect(move).toBeVisible();
	await page.route(scripts, (route) => route.abort());
	await move.click();
	await expect(failedLine(page)).toBeVisible();
	await page.unroute(scripts);
	await failedLine(page).click();
	await expect(page.getByRole('dialog', { name: 'העברה למכשיר אחר' })).toBeVisible();
});

test('a hard-mode link touches only the hard run', async ({ page }) => {
	const link = await linkWith(page, 'דיזנגוף', true);
	await visit(page);
	await guessStreet(page, 'אבן גבירול');
	const [normal] = await saved(page);
	await page.goto('about:blank');
	await visit(page, link);
	await expect(page.getByText('המשחק מהקישור נטען')).toBeVisible();
	await expect(hardMode(page)).toBeChecked();
	const [normalAfter, hard] = await saved(page);
	expect(normalAfter).toBe(normal);
	expect(hard).toContain('"named":[');
	await hardMode(page).uncheck();
	await expect(page.getByRole('status')).toContainText(' 1 מתוך ');
	expect(await saved(page)).toEqual([normal, hard]);
});

test('the sending view', async ({ page }) => {
	await visit(page);
	await guessStreet(page, 'דיזנגוף');
	await sendingView(page);
	await matchesPicture(page, 'move-sending.png');
});

test('the question when the device already has a run', async ({ page }) => {
	await visit(page);
	await guessStreet(page, 'אבן גבירול');
	await page.goto('about:blank');
	await visit(page, dizengoffLink);
	await expect(question(page)).toBeVisible();
	await matchesPicture(page, 'move-question.png');
});
