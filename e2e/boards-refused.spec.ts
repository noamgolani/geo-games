import { expect, test } from '@playwright/test';
import { answered, boardsDatabase, both, openBoards, play, serverSays } from './boards-play.ts';
import { matchesPicture } from './play.ts';

for (const { locale, words, entry, nickname, suffix } of both)
	test.describe(`a nickname that is not taken in, in ${locale}`, () => {
		test.use({ locale, viewport: { width: 360, height: 740 } });

		for (const refused of ['boards', 'day', 'network', 'again'] as const)
			test(`a new board refused because of ${refused}`, async ({ page }) => {
				await play(page);
				await openBoards(page, entry);
				await serverSays(page, { boards: false, refused }, 403);
				const dialog = page.getByRole('dialog');
				await dialog.getByRole('button', { name: words.start }).click();
				const box = dialog.getByRole('textbox');
				await box.fill(nickname);
				await box.press('Enter');
				await expect(dialog.getByText(words.lines[refused])).toBeVisible();
				await expect(box).toHaveValue(nickname);
				await matchesPicture(page, `board-refused-${refused}${suffix}.png`);
			});
	});

for (const { locale, words, entry, suffix } of both)
	test.describe(`a start with no answer, in ${locale}`, () => {
		test.use({ locale, viewport: { width: 360, height: 740 } });

		test('a start whose answer is lost shows the boards before trying again', async ({ page }) => {
			const database = boardsDatabase();
			await play(page, database);
			await openBoards(page, entry);
			await page.route(
				'**/api/boards',
				async (route) => {
					await answered(route.request().postData(), database);
					await route.abort();
				},
				{ times: 1 }
			);
			const dialog = page.getByRole('dialog');
			await dialog.getByRole('button', { name: words.start }).click();
			await dialog.getByRole('textbox').fill('O’Neil');
			await dialog.getByRole('textbox').press('Enter');
			await expect(page.getByRole('dialog', { name: words.titles.list })).toBeVisible();
			await expect(dialog.getByText(words.lost)).toBeVisible();
			await expect(dialog.getByRole('listitem')).toHaveCount(1);
			await matchesPicture(page, `board-start-lost${suffix}.png`);
			await dialog.getByRole('button', { name: words.start }).click();
			await expect(dialog.getByRole('textbox')).toHaveValue('O’Neil');
		});

		test('when the boards cannot load either, only that is said', async ({ page }) => {
			await play(page);
			await openBoards(page, entry);
			await page.route('**/api/boards', (route) => route.abort());
			const dialog = page.getByRole('dialog');
			await dialog.getByRole('button', { name: words.start }).click();
			await dialog.getByRole('textbox').fill('Dana');
			await dialog.getByRole('textbox').press('Enter');
			await expect(dialog.getByText(words.lines.unreachable)).toBeVisible();
			await expect(dialog.getByText(words.lost)).toHaveCount(0);
			await expect(dialog.getByRole('button', { name: words.retry })).toBeVisible();
		});
	});

for (const { locale, words, entry, suffix } of both)
	test.describe(`a start that sends nothing, in ${locale}`, () => {
		test.use({ locale, viewport: { width: 360, height: 740 } });

		test('a nickname that breaks the rules, no connection and a device that cannot save', async ({
			page,
			context
		}) => {
			const asked = await play(page);
			await openBoards(page, entry);
			const dialog = page.getByRole('dialog');
			await dialog.getByRole('button', { name: words.start }).click();
			const box = dialog.getByRole('textbox');
			await box.fill('12345');
			await box.press('Enter');
			await expect(dialog.getByText(words.lines.nickname)).toBeVisible();
			await matchesPicture(page, `board-refused-nickname${suffix}.png`);
			await box.press('Backspace');
			await expect(dialog.getByText(words.lines.nickname)).toHaveCount(0);
			await expect(dialog.getByText(words.longest)).toBeVisible();
			await expect(box).toHaveAttribute('aria-invalid', 'false');
			await box.fill('O’Neil');
			await context.setOffline(true);
			await box.press('Enter');
			await expect(dialog.getByText(words.lines.offline)).toBeVisible();
			await matchesPicture(page, `board-refused-offline${suffix}.png`);
			await context.setOffline(false);
			await page.evaluate(() => {
				localStorage.removeItem('boards-secret');
				Storage.prototype.setItem = () => {
					throw new Error('full');
				};
			});
			await box.press('Enter');
			await expect(dialog.getByText(words.lines.storage)).toBeVisible();
			await matchesPicture(page, `board-refused-storage${suffix}.png`);
			expect(asked).not.toContain('/api/boards');
		});
	});
