import { expect, test } from '@playwright/test';
import {
	boardCode,
	boardsDatabase,
	boardWith,
	home,
	keepSecret,
	openBoards,
	play
} from './boards-play.ts';
import { matchesPicture, settled } from './play.ts';

test('a player who never used boards loads no board file and sends no request', async ({
	page
}) => {
	const asked = await play(page);
	await matchesPicture(page, 'boards-entry.png');
	expect(boardCode(asked)).toEqual([]);
	await openBoards(page);
	await expect(page.getByText('אין לכם עדיין לוח.')).toBeVisible();
	expect(boardCode(asked)).toHaveLength(1);
	expect(asked).not.toContain('/api/boards');
	expect(await page.evaluate(() => localStorage.getItem('boards-secret'))).toBeNull();
	await matchesPicture(page, 'my-boards-empty.png');
});

for (const { locale, width, picture } of [
	{ locale: 'en-US', width: 390, picture: 'boards-entry-english.png' },
	{ locale: 'he-IL', width: 360, picture: 'boards-entry-narrow.png' }
])
	test.describe(`the three buttons in ${locale} at ${width} pixels`, () => {
		test.use({ locale, viewport: { width, height: 740 } });

		test('each keeps its words on one line', async ({ page }) => {
			await play(page);
			const words = page.locator('footer .actions button span');
			await expect(words).toHaveCount(3);
			expect(
				await words.evaluateAll((spans) => spans.map((span) => span.getClientRects().length))
			).toEqual([1, 1, 1]);
			await matchesPicture(page, picture);
		});
	});

for (const { others, label, picture } of [
	{
		others: ['דנה', 'יוסי', 'Maya', 'סבתא של איתי'],
		label: /ועוד 2$/u,
		picture: 'my-boards-more.png'
	},
	{ others: [], label: 'רק אתם בינתיים', picture: 'my-boards-alone.png' }
])
	test(`a board with ${others.length} other people in the list`, async ({ page }) => {
		const database = boardsDatabase();
		await boardWith(database, others);
		await keepSecret(page);
		await play(page, database);
		await openBoards(page);
		await expect(page.getByRole('dialog').getByRole('button', { name: label })).toBeVisible();
		await matchesPicture(page, picture);
	});

test('the list shows the boards of the player, and works from the keyboard', async ({ page }) => {
	const database = boardsDatabase();
	await boardWith(database, ['דנה', 'יוסי', 'Maya', 'סבתא של איתי']);
	await boardWith(database, ['סבתא של איתי', 'Maya']);
	await boardWith(database, []);
	await keepSecret(page);
	await play(page, database);
	const entry = page.getByRole('button', { name: 'לוח חברים' });
	await entry.focus();
	await page.keyboard.press('Enter');
	const list = page.getByRole('dialog', { name: 'הלוחות שלי' });
	await expect(list.getByRole('listitem')).toHaveCount(3);
	await expect(list.getByRole('button', { name: 'סגירה' })).toBeFocused();
	await expect(list.getByRole('button', { name: /ועוד 2$/u })).toBeVisible();
	await expect(list.getByRole('button', { name: 'רק אתם בינתיים' })).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(list).toBeHidden();
	await expect(entry).toBeFocused();
});

test('names in Hebrew and English read the right way round in the list', async ({ page }) => {
	const database = boardsDatabase();
	await boardWith(database, ['סבתא של איתי', 'Maya']);
	await keepSecret(page);
	await play(page, database);
	await openBoards(page);
	await expect(page.getByRole('dialog').locator('bdi')).toHaveCount(2);
	await matchesPicture(page, 'my-boards.png');
	await page.getByRole('button', { name: 'סגירה' }).click();
	await page.getByRole('button', { name: 'English' }).click();
	await openBoards(page, 'Friends board');
	await expect(page.getByRole('dialog', { name: 'My boards' }).locator('bdi')).toHaveCount(2);
	await matchesPicture(page, 'my-boards-english.png');
});

test('a failure is never shown as an empty list, and trying again brings the boards', async ({
	page
}) => {
	const database = boardsDatabase();
	await boardWith(database, ['דנה']);
	await keepSecret(page);
	await play(page, database);
	await page.route('**/api/boards', (route) => route.fulfill({ body: '<!doctype html>' }));
	await openBoards(page);
	await expect(page.getByText('אי אפשר להגיע ללוחות כרגע.')).toBeVisible();
	await matchesPicture(page, 'boards-unreachable.png');
	await page.unroute('**/api/boards');
	await page.route('**/api/boards', (route) => route.fulfill({ status: 429 }));
	const retry = page.getByRole('button', { name: 'ניסיון נוסף' });
	await retry.click();
	await expect(page.getByText('הפעולה לא הצליחה. נסו שוב עוד רגע.')).toBeVisible();
	await page.unroute('**/api/boards');
	await retry.click();
	await expect(page.getByRole('dialog').getByRole('listitem')).toHaveText('דנה');
});

test('offline the list says so and the game plays on', async ({ page, context }) => {
	await keepSecret(page);
	await play(page);
	await openBoards(page);
	await expect(page.getByRole('button', { name: 'לוח חדש' })).toBeVisible();
	await page.getByRole('button', { name: 'סגירה' }).click();
	await context.setOffline(true);
	await openBoards(page);
	await expect(page.getByText('אין חיבור לאינטרנט')).toBeVisible();
	await page.getByRole('button', { name: 'סגירה' }).click();
	await page.getByRole('textbox').fill('דיזנגוף');
	await page.getByRole('textbox').press('Enter');
	await expect(page.getByRole('status')).toContainText('1 מתוך');
});

test('the other address offers the boards, and the game, on rehov.app', async ({ page }) => {
	const asked = await play(page, boardsDatabase(), 'https://geo-games.pages.dev');
	const links = page.getByRole('dialog').getByRole('link');
	await openBoards(page);
	await expect(links).toHaveCount(1);
	await page.getByRole('button', { name: 'סגירה' }).click();
	await page.getByRole('textbox').fill('דיזנגוף');
	await page.getByRole('textbox').press('Enter');
	await settled(page);
	await openBoards(page);
	await expect(links.first()).toHaveAttribute('href', `${home}/`);
	await expect(links.last()).toHaveAttribute('href', /^https:\/\/rehov\.app\/#run=1[\w-]+$/u);
	await matchesPicture(page, 'boards-elsewhere.png');
	await page.getByRole('button', { name: 'סגירה' }).click();
	await page.getByRole('button', { name: 'English' }).click();
	await openBoards(page, 'Friends board');
	await expect(links).toHaveText(['Open rehov.app', 'Take my game there']);
	await matchesPicture(page, 'boards-elsewhere-english.png');
	expect(asked).not.toContain('/api/boards');
});
