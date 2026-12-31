import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { onRequest } from '../server/functions/api/boards.ts';
import { localDatabase } from '../server/local-database.ts';
import { guessStreet, settled } from './play.ts';

const startBoard = async () => {
	const response = await fetch('/api/boards', {
		method: 'POST',
		body: JSON.stringify({
			action: 'start',
			secret: 'A'.repeat(43),
			nickname: 'דנה',
			score: [1, 200, 0, 0]
		})
	});
	return response.json();
};

test('with boards on, nothing is asked until they are opened, and then the Function and its local database answer', async ({
	page
}) => {
	const { sqlite, database } = localDatabase();
	sqlite.exec(readFileSync('server/create-board-tables.sql', 'utf8'));
	const asked: string[] = [];
	await page.route('https://rehov.app/**', async (route) => {
		const sent = route.request();
		const { pathname } = new URL(sent.url());
		asked.push(pathname);
		if (pathname !== '/api/boards')
			return route.fulfill({
				path: join('build-boards', pathname === '/' ? 'index.html' : pathname)
			});
		const request = new Request(sent.url(), {
			method: sent.method(),
			headers: {
				Origin: new URL(sent.frame().url()).origin,
				'CF-Connecting-IP': '192.0.2.1'
			},
			body: sent.postData()
		});
		const answer = await onRequest({ request, env: { BOARDS: database } });
		return route.fulfill({
			status: answer.status,
			headers: Object.fromEntries(answer.headers),
			body: await answer.text()
		});
	});
	await page.goto('https://rehov.app/');
	await settled(page);
	await guessStreet(page, 'דיזנגוף');
	await page.getByRole('button', { name: 'שיתוף' }).click();
	await expect(page.getByRole('dialog')).toBeVisible();
	expect(asked).not.toContain('/api/boards');
	const answered = page.waitForResponse('**/api/boards');
	await page.evaluate(() => dispatchEvent(new Event('boards')));
	expect((await answered).status()).toBe(403);
	const started = await page.evaluate(startBoard);
	expect(started).toMatchObject({ boards: true });
	expect(sqlite.prepare('SELECT nickname FROM members').all()).toEqual([{ nickname: 'דנה' }]);
});
