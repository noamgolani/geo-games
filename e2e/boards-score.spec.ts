import { expect, type Page, test } from '@playwright/test';
import {
	answered,
	boardCode,
	boardsDatabase,
	boardWith,
	hide,
	keepSecret,
	play
} from './boards-play.ts';
import { guessStreet, settled } from './play.ts';

const inBoard = async (page: Page) => {
	const database = boardsDatabase();
	await boardWith(database, ['דנה']);
	await keepSecret(page);
	await page.addInitScript(() => {
		if (localStorage.getItem('boards-sent') === null) localStorage.setItem('boards-sent', '');
	});
	return database;
};

test('a player who never used boards plays with no board file and no request', async ({ page }) => {
	const asked = await play(page);
	await guessStreet(page, 'דיזנגוף');
	await hide(page);
	await settled(page);
	expect(boardCode(asked)).toEqual([]);
	expect(asked).not.toContain('/api/boards');
});

test('for a player in a board the score is sent when the game opens and when the page is hidden', async ({
	page
}) => {
	const database = await inBoard(page);
	const opening = page.waitForRequest('**/api/boards');
	const asked = await play(page, database);
	expect((await opening).postDataJSON()).toEqual({
		action: 'score',
		secret: expect.stringMatching(/^[\w-]{43}$/u),
		score: [0, 0, 0, 0]
	});
	expect(boardCode(asked)).toHaveLength(1);
	await expect(page.getByRole('dialog')).toHaveCount(0);
	await guessStreet(page, 'דיזנגוף');
	const [hidden] = await Promise.all([page.waitForRequest('**/api/boards'), hide(page)]);
	expect(hidden.postDataJSON().score).toEqual([1, expect.any(Number), 0, 0]);
});

test('a send that never gets an answer changes nothing in the game', async ({ page }) => {
	const database = await inBoard(page);
	await play(page, database);
	await page.route('**/api/boards', () => new Promise(() => {}));
	await guessStreet(page, 'דיזנגוף');
	await Promise.all([page.waitForRequest('**/api/boards'), hide(page)]);
	await guessStreet(page, 'אלנבי');
	await expect(page.getByRole('status')).toContainText('2 מתוך');
	await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('a score that was not confirmed is sent when the game opens again', async ({ page }) => {
	const database = await inBoard(page);
	await play(page, database);
	await guessStreet(page, 'דיזנגוף');
	await page.route('**/api/boards', (route) => route.abort(), { times: 1 });
	await Promise.all([page.waitForRequest('**/api/boards'), hide(page)]);
	const [again] = await Promise.all([page.waitForRequest('**/api/boards'), page.reload()]);
	expect(again.postDataJSON().score).toEqual([1, expect.any(Number), 0, 0]);
	const { body } = await answered(again.postData(), database);
	expect(JSON.parse(body)).toMatchObject({ boards: true });
});
