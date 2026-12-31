import { expect, type Page, test } from '@playwright/test';
import {
	boardsDatabase,
	boardWith,
	both,
	home,
	keepRuns,
	keepSecret,
	openBoards,
	play
} from './boards-play.ts';
import { matchesPicture } from './play.ts';

const kept = (page: Page) => page.evaluate(() => Object.fromEntries(Object.entries(localStorage)));

for (const { locale, words, suffix } of both)
	for (const width of [360, 412])
		test.describe(`leaving in ${locale} at ${width} pixels`, () => {
			test.use({ locale, viewport: { width, height: 740 } });

			test('leaving asks first, and the last board takes the secret with it', async ({ page }) => {
				const database = boardsDatabase();
				const link = await boardWith(database, ['דנה']);
				await keepSecret(page);
				await keepRuns(page, 20, 5);
				await play(page, database, home, link);
				const dialog = page.getByRole('dialog');
				await dialog.getByRole('button', { name: words.leave.open }).click();
				await expect(page.getByRole('dialog', { name: words.leave.title })).toBeVisible();
				await expect(dialog.getByText(words.leave.line)).toBeVisible();
				await matchesPicture(page, `board-leave-${width}${suffix}.png`);
				await dialog.getByRole('button').last().click();
				await expect(dialog.getByRole('row')).toHaveCount(3);
				const before = await kept(page);
				expect(before).toHaveProperty('boards-sent');
				await dialog.getByRole('button', { name: words.leave.open }).click();
				await dialog.getByRole('button', { name: words.leave.yes, exact: true }).click();
				await expect(dialog.getByText(words.leave.done)).toBeVisible();
				await expect(dialog.getByText(words.lines.list)).toBeVisible();
				const { 'boards-secret': secret, 'boards-sent': sent, ...rest } = before;
				expect([secret, sent]).not.toContain(undefined);
				expect(await kept(page)).toEqual(rest);
			});
		});

for (const { locale, words, entry, suffix } of both)
	for (const width of [360, 412])
		test.describe(`deleting my data in ${locale} at ${width} pixels`, () => {
			test.use({ locale, viewport: { width, height: 740 } });

			test('deleting my data asks first, and a failure changes nothing', async ({ page }) => {
				const database = boardsDatabase();
				await boardWith(database, ['דנה']);
				await boardWith(database, []);
				await keepSecret(page);
				await play(page, database);
				await openBoards(page, entry);
				const dialog = page.getByRole('dialog');
				await expect(dialog.getByRole('listitem')).toHaveCount(2);
				await dialog.getByRole('button', { name: words.erase.open }).click();
				await expect(dialog.getByText(words.erase.line)).toBeVisible();
				await matchesPicture(page, `board-erase-${width}${suffix}.png`);
				const before = await kept(page);
				await page.route('**/api/boards', (route) => route.abort(), { times: 1 });
				await dialog.getByRole('button', { name: words.erase.yes, exact: true }).click();
				await expect(dialog.getByText(words.lines.unreachable)).toBeVisible();
				await matchesPicture(page, `board-erase-failed-${width}${suffix}.png`);
				expect(await kept(page)).toEqual(before);
				await dialog.getByRole('button', { name: words.erase.yes, exact: true }).click();
				await expect(dialog.getByText(words.erase.done)).toBeVisible();
				await expect(dialog.getByText(words.lines.list)).toBeVisible();
				await expect(dialog.getByRole('button', { name: words.erase.open })).toHaveCount(0);
				expect(Object.keys(await kept(page)).filter((key) => key.startsWith('boards'))).toEqual([]);
			});
		});

for (const { locale, words, suffix } of both)
	test.describe(`the messages after leaving and deleting, in ${locale}`, () => {
		test.use({ locale, viewport: { width: 360, height: 740 } });

		test('leaving one of two boards keeps the secret and the other board, until all is deleted', async ({
			page
		}) => {
			const database = boardsDatabase();
			const link = await boardWith(database, ['דנה']);
			await boardWith(database, ['Maya']);
			await keepSecret(page);
			await play(page, database, home, link);
			const dialog = page.getByRole('dialog');
			await dialog.getByRole('button', { name: words.leave.open }).click();
			await dialog.getByRole('button', { name: words.leave.yes, exact: true }).click();
			await expect(dialog.getByText(words.leave.done)).toBeVisible();
			await expect(dialog.getByRole('listitem')).toHaveCount(1);
			expect(await kept(page)).toHaveProperty('boards-secret');
			await matchesPicture(page, `board-left${suffix}.png`);
			await dialog.getByRole('button', { name: words.erase.open }).click();
			await dialog.getByRole('button', { name: words.erase.yes, exact: true }).click();
			await expect(dialog.getByText(words.erase.done)).toBeVisible();
			await expect(dialog.getByText(words.lines.list)).toBeVisible();
			await matchesPicture(page, `board-erased${suffix}.png`);
		});
	});
