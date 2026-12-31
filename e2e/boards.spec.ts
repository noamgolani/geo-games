import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { onRequest } from '../server/functions/api/boards.ts';
import { localDatabase } from '../server/local-database.ts';
import { guessStreet, settled } from './play.ts';

test('with boards on, nothing is asked until they are opened, and then the local database answers', async ({
	page
}) => {
	const { database } = localDatabase();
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
			headers: { Origin: new URL(sent.frame().url()).origin }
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
	expect(await (await answered).json()).toEqual({ boards: true });
});
