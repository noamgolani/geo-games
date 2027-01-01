import { expect, test } from '@playwright/test';
import type { Member } from '../src/lib/boards-client.ts';
import {
	boardsDatabase,
	boardWith,
	both,
	follow,
	home,
	keepSecret,
	madeUp,
	openBoards,
	play,
	serverSays,
	showBoard,
	withShareSheet
} from './boards-play.ts';
import { matchesPicture } from './play.ts';

const today = new Date().toISOString().slice(0, 10);

const long: Member[] = ['Alexandra', 'שירה', 'אלכסנדרה הגדולה מיפו', 'Alexandra Montefiore'].map(
	(nickname, at) => ({ nickname, own: at === 1, day: today, score: [90 - at, 27_000, 9, 2700] })
);

for (const { locale, words, suffix } of both)
	test.describe(`a board on a phone that is turned, in ${locale}`, () => {
		test.use({ locale, viewport: { width: 360, height: 740 } });

		test('the headings stay under the title, and long nicknames stay on one line', async ({
			page
		}) => {
			const dialog = await showBoard(page, long);
			await page.setViewportSize({ width: 874, height: 338 });
			await expect(dialog).toHaveCSS('width', '560px');
			await dialog.evaluate((element) => {
				element.scrollTop = 60;
			});
			const gap = () =>
				dialog.evaluate((element) => {
					const [title, headings] = ['.sets-top', '[role="table"] > [role="row"]'].map((part) =>
						element.querySelector(part)?.getBoundingClientRect()
					);
					return (headings?.top ?? NaN) - (title?.bottom ?? NaN);
				});
			await expect.poll(gap).toBeCloseTo(-1, 0);
			const heights = await dialog
				.locator('[role="rowheader"] bdi')
				.evaluateAll((all) => all.map((name) => name.getBoundingClientRect().height));
			expect(Math.max(...heights)).toBeLessThan(30);
			await dialog.evaluate((element) => {
				element.scrollTop = 0;
			});
			await matchesPicture(page, `board-turned${suffix}.png`);
			await page.keyboard.press('Tab');
			await expect(dialog.getByRole('button', { name: words.close })).toBeFocused();
			await dialog.evaluate((element) => {
				element.scrollTop = 90;
			});
			await matchesPicture(page, `board-turned-scrolled${suffix}.png`);
		});
	});

for (const { locale, words } of both)
	test.describe(`a press on a board on a turned phone, in ${locale}`, () => {
		test.use({ locale, viewport: { width: 874, height: 338 } });

		test('what a press did is said beside the buttons, and two rows stay in view', async ({
			page,
			context
		}) => {
			await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: home });
			const dialog = await showBoard(page, long);
			await dialog.getByRole('button', { name: words.copy }).click();
			const said = dialog.getByText(words.copied);
			await expect(said).toBeVisible();
			const [line, button, second] = await Promise.all(
				[
					said,
					dialog.getByRole('button', { name: words.copy }),
					dialog.getByRole('rowheader').nth(1)
				].map((part) => part.boundingBox())
			);
			const middle = (box = line) => (box?.y ?? NaN) + (box?.height ?? NaN) / 2;
			expect(Math.abs(middle() - middle(button))).toBeLessThan(4);
			expect((second?.y ?? NaN) + (second?.height ?? NaN)).toBeLessThanOrEqual(338 - 20);
		});
	});

const insideOnAnIPhone = { width: 514, height: 338 };

const fifty: Member[] = Array.from({ length: 50 }, (_, at) => ({
	nickname: ['Alexandra Montefiore', 'אלכסנדרה הגדולה מיפו'][at] ?? `player ${at}`,
	own: at === 49,
	day: today,
	score: [99 - at, 27_000 - at, 0, 0]
}));

for (const { locale, words } of both)
	test.describe(`the longest title and buttons on a turned phone, in ${locale}`, () => {
		test.use({ locale, viewport: insideOnAnIPhone });

		test('two rows stay in view, and each button keeps to one line', async ({ page }) => {
			await withShareSheet(page);
			const dialog = await showBoard(page, fifty);
			await expect(dialog.getByRole('heading')).toContainText('47');
			const second = await dialog.getByRole('rowheader').nth(1).boundingBox();
			expect((second?.y ?? NaN) + (second?.height ?? NaN)).toBeLessThanOrEqual(338);
			const lines = (name: string) =>
				dialog.getByRole('button', { name }).evaluate((button) => {
					const range = document.createRange();
					range.selectNodeContents(button);
					return new Set([...range.getClientRects()].map(({ top }) => Math.round(top))).size;
				});
			expect(await Promise.all([words.send, words.refresh].map((name) => lines(name)))).toEqual([
				1, 1
			]);
		});
	});

for (const { locale, words, entry } of both)
	test.describe(`the other views of the boards on a turned phone, in ${locale}`, () => {
		test.use({ locale, viewport: insideOnAnIPhone });

		test('the last button of each can be reached, and nothing runs off the side', async ({
			page
		}) => {
			const database = boardsDatabase();
			await boardWith(database, ['Alexandra Montefiore', 'אלכסנדרה הגדולה מיפו']);
			await keepSecret(page);
			await play(page, database);
			await openBoards(page, entry);
			const dialog = page.getByRole('dialog');
			const ends = async (last: string) => {
				const button = dialog.getByRole('button', { name: last, exact: true });
				await expect(button).toBeVisible();
				await dialog.evaluate((element) => {
					element.scrollTop = element.scrollHeight;
				});
				await expect(button).toBeInViewport({ ratio: 1 });
				expect(
					await dialog.evaluate((element) => element.scrollWidth - element.clientWidth)
				).toBeLessThanOrEqual(0);
			};
			await ends(words.erase.open);
			await dialog.getByRole('button', { name: words.erase.open }).click();
			await ends(words.erase.yes);
			await dialog.getByRole('button').last().click();
			await dialog.getByRole('button', { name: words.start }).click();
			await ends(words.enter.start);
			await dialog.getByRole('textbox').fill('Dana');
			await dialog.getByRole('textbox').press('Enter');
			await ends(words.toBoard);
			await dialog.getByRole('button', { name: words.toBoard }).click();
			await ends(words.leave.open);
			await serverSays(page, {});
			await dialog.getByRole('button', { name: words.refresh }).click();
			await ends(words.retry);
		});
	});

for (const { locale, words } of both)
	test.describe(`typing a nickname on a turned phone, in ${locale}`, () => {
		test.use({ locale, viewport: insideOnAnIPhone });

		test('the box and the line under it stay in view above the keyboard', async ({ page }) => {
			await play(page);
			await serverSays(page, { boards: true, members: 49 });
			await follow(page, madeUp);
			const dialog = page.getByRole('dialog', { name: words.titles.join });
			const box = dialog.getByRole('textbox', { name: words.nickname });
			await box.click();
			await page.setViewportSize({ width: 514, height: 140 });
			const inView = async (line: string) => {
				await expect(dialog.getByText(line)).toBeInViewport({ ratio: 1 });
				const [title, field] = await Promise.all(
					[dialog.locator('.sets-top'), box].map((part) => part.boundingBox())
				);
				expect(field?.y).toBeGreaterThanOrEqual((title?.y ?? NaN) + (title?.height ?? NaN) - 2);
				await expect(box).toBeInViewport({ ratio: 1 });
			};
			await expect(() => inView(words.longest)).toPass({ timeout: 5000 });
			await serverSays(page, { boards: false, refused: 'taken' });
			await box.fill('dana');
			await box.press('Enter');
			await expect(() => inView(words.lines.taken)).toPass({ timeout: 5000 });
			await expect(box).toBeFocused();
		});
	});

const refusals = [
	'nickname',
	'boards',
	'day',
	'network',
	'unreachable',
	'offline',
	'storage'
] as const;

for (const { locale, words } of both)
	test.describe(`a refused nickname on a turned phone, in ${locale}`, () => {
		test.use({ locale, viewport: insideOnAnIPhone });

		for (const refused of refusals)
			test(`the line for ${refused} keeps to one line`, async ({ page }) => {
				await play(page);
				await serverSays(page, { boards: true, members: 49 });
				await follow(page, madeUp);
				const box = page.getByRole('dialog').getByRole('textbox', { name: words.nickname });
				await box.fill('dana');
				await serverSays(page, { boards: false, refused });
				await box.press('Enter');
				const line = page.locator('#nickname-line');
				await expect(line).toHaveText(words.lines[refused]);
				expect((await line.boundingBox())?.height).toBeLessThan(40);
			});
	});
