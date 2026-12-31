import { expect, test } from '@playwright/test';
import { contact, he } from '../src/lib/boards-strings.ts';
import {
	boardCode,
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
	withShareSheet
} from './boards-play.ts';
import { guessStreet, matchesPicture } from './play.ts';

const widths = [360, 412];

for (const { locale, words, entry, nickname, suffix } of both)
	for (const width of widths)
		test.describe(`starting in ${locale} at ${width} pixels`, () => {
			test.use({ locale, viewport: { width, height: 740 } });

			test('a board is started, and its link is sent and never shown', async ({ page }) => {
				await withShareSheet(page);
				await play(page);
				await openBoards(page, entry);
				const dialog = page.getByRole('dialog');
				await dialog.getByRole('button', { name: words.start }).click();
				await expect(dialog.getByRole('heading')).toBeFocused();
				await expect(dialog.getByText(words.lines.start)).toBeVisible();
				await matchesPicture(page, `board-start-${width}${suffix}.png`);
				await dialog.getByRole('textbox', { name: words.nickname }).fill(nickname);
				await dialog.getByRole('button', { name: words.enter.start }).click();
				await expect(page.getByRole('dialog', { name: words.titles.ready })).toBeVisible();
				await matchesPicture(page, `board-ready-${width}${suffix}.png`);
				await dialog.getByRole('button', { name: words.send }).click();
				await expect(page.locator('html')).toHaveAttribute(
					'data-shared',
					/^https:\/\/rehov\.app\/#board=1[\w-]{22}$/u
				);
				await expect(dialog).not.toContainText('#board');
				await dialog.getByRole('button', { name: words.toBoard }).click();
				await expect(dialog.getByRole('row')).toHaveCount(2);
			});
		});

for (const { locale, words, nickname, suffix } of both)
	for (const width of widths)
		test.describe(`joining in ${locale} at ${width} pixels`, () => {
			test.use({ locale, viewport: { width, height: 740 } });

			test('a link is joined with a nickname, and the board opens', async ({ page }) => {
				const database = boardsDatabase();
				const link = await boardWith(database, ['דנה', 'Maya']);
				await play(page, database, home, link);
				const dialog = page.getByRole('dialog', { name: words.titles.join });
				await expect(dialog.getByText(words.members(3))).toBeVisible();
				await expect(page).toHaveURL(`${home}/`);
				await matchesPicture(page, `board-join-${width}${suffix}.png`);
				await dialog.getByRole('button', { name: words.keep }).click();
				const items = (words.kept[0] ?? '').split('\n');
				await expect(
					dialog.getByRole('paragraph').filter({ hasText: items[0] }).locator('span')
				).toHaveText(items);
				await matchesPicture(page, `board-join-kept-${width}${suffix}.png`);
				const box = dialog.getByRole('textbox', { name: words.nickname });
				await box.fill('maya');
				await box.press('Enter');
				await expect(dialog.getByText(words.lines.taken)).toBeInViewport({ ratio: 1 });
				await expect(dialog.getByRole('button', { name: words.enter.join })).toBeInViewport({
					ratio: 0.95
				});
				await expect(box).toHaveValue('maya');
				await matchesPicture(page, `board-taken-${width}${suffix}.png`);
				await box.fill(nickname);
				await matchesPicture(page, `board-nickname-${width}${suffix}.png`);
				await box.press('Enter');
				const board = page.getByRole('dialog');
				await expect(board.getByText(words.joined)).toBeVisible();
				await expect(board.getByRole('row')).toHaveCount(5);
				await matchesPicture(page, `board-joined-${width}${suffix}.png`);
			});

			test('a full board offers a new one', async ({ page }) => {
				await play(page);
				await serverSays(page, { boards: true, members: 50 });
				await follow(page, madeUp);
				const dialog = page.getByRole('dialog', { name: words.titles.full });
				await expect(dialog.getByText(words.lines.full)).toBeVisible();
				await matchesPicture(page, `board-full-${width}${suffix}.png`);
				await dialog.getByRole('button', { name: words.start }).click();
				await expect(page.getByRole('dialog', { name: words.titles.start })).toBeVisible();
			});
		});

for (const { locale, words, suffix } of both)
	test.describe(`reading what is kept, in ${locale}`, () => {
		test.use({ locale, viewport: { width: 360, height: 740 } });

		test('the end of the text and the button to join can be scrolled to', async ({ page }) => {
			const database = boardsDatabase();
			await play(page, database, home, await boardWith(database, ['דנה', 'Maya']));
			const dialog = page.getByRole('dialog', { name: words.titles.join });
			await dialog.getByRole('button', { name: words.keep }).click();
			await dialog.evaluate((element) => {
				element.scrollTop = element.scrollHeight;
			});
			await expect(dialog.getByText(contact)).toBeInViewport({ ratio: 1 });
			await expect(dialog.getByRole('button', { name: words.enter.join })).toBeInViewport({
				ratio: 1
			});
			await matchesPicture(page, `board-join-kept-end${suffix}.png`);
		});
	});

for (const { locale, words } of both)
	test.describe(`typing a nickname, in ${locale}`, () => {
		test.use({ locale, viewport: { width: 412, height: 783 } });

		test('the button to join stays in view when a keyboard takes the lower half', async ({
			page
		}) => {
			const database = boardsDatabase();
			await play(page, database, home, await boardWith(database, ['דנה', 'Maya']));
			const dialog = page.getByRole('dialog', { name: words.titles.join });
			const box = dialog.getByRole('textbox', { name: words.nickname });
			await box.click();
			await page.setViewportSize({ width: 412, height: 423 });
			await expect(dialog.getByRole('button', { name: words.enter.join })).toBeInViewport({
				ratio: 0.95
			});
			await expect(box).toBeInViewport({ ratio: 1 });
			await expect(box).toBeFocused();
		});
	});

for (const { locale, words, suffix } of both)
	test.describe(`a link that cannot be joined, in ${locale}`, () => {
		test.use({ locale, viewport: { width: 360, height: 740 } });

		for (const { name, link, status, answer, line } of [
			{
				name: 'gone',
				link: madeUp,
				status: 403,
				answer: { boards: false, refused: 'gone' },
				line: words.lines.gone
			},
			{ name: 'cut', link: madeUp.slice(0, -3), status: 200, answer: {}, line: words.lines.cut },
			{
				name: 'version',
				link: madeUp.replace('=1', '=2'),
				status: 200,
				answer: {},
				line: words.lines.version
			},
			{ name: 'busy', link: madeUp, status: 429, answer: {}, line: words.lines.busy },
			{ name: 'unreachable', link: madeUp, status: 200, answer: {}, line: words.lines.unreachable }
		])
			test(`a link that is ${name}`, async ({ page }) => {
				await play(page);
				await serverSays(page, answer, status);
				await follow(page, link);
				await expect(page.getByRole('dialog').getByText(line)).toBeVisible();
				await matchesPicture(page, `board-link-${name}${suffix}.png`);
			});

		test('a cut link can only be closed, and another version reloads the page', async ({
			page
		}) => {
			await play(page);
			await follow(page, madeUp.slice(0, -3));
			const dialog = page.getByRole('dialog', { name: words.titles.join });
			await expect(dialog.getByRole('button')).toHaveText([words.close, words.close]);
			await dialog.getByRole('button').last().click();
			await expect(dialog).toBeHidden();
			await follow(page, madeUp.replace('=1', '=2'));
			await Promise.all([
				page.waitForEvent('load'),
				dialog.getByRole('button', { name: words.reload }).click()
			]);
			await expect(dialog).toBeHidden();
			await expect(page).toHaveURL(`${home}/`);
		});
	});

test('a link to a board the player is in opens it without asking', async ({ page }) => {
	const database = boardsDatabase();
	const link = await boardWith(database, ['דנה']);
	await keepSecret(page);
	await play(page, database, home, link);
	const board = page.getByRole('dialog', { name: 'דנה' });
	await expect(board.getByRole('row')).toHaveCount(3);
	await expect(board.getByRole('heading')).toBeFocused();
	await expect(board.getByRole('textbox')).toHaveCount(0);
	await expect(board.getByText(he.joined)).toHaveCount(0);
});

test('starting sends the score, and without a share sheet the link is copied', async ({
	page,
	context
}) => {
	await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: home });
	await play(page);
	await guessStreet(page, 'דיזנגוף');
	await openBoards(page);
	const dialog = page.getByRole('dialog');
	await dialog.getByRole('button', { name: he.start }).click();
	await dialog.getByRole('textbox').fill('שירה');
	const [request] = await Promise.all([
		page.waitForRequest('**/api/boards'),
		dialog.getByRole('button', { name: he.enter.start }).click()
	]);
	expect(request.postDataJSON()).toMatchObject({
		action: 'start',
		nickname: 'שירה',
		score: [1, expect.any(Number), 0, 0]
	});
	await expect(dialog.getByRole('button')).toHaveText([he.copy, he.toBoard]);
	await dialog.getByRole('button', { name: he.copy }).click();
	await expect(dialog.getByText(he.copied)).toBeVisible();
	await matchesPicture(page, 'board-ready-copied.png');
	expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(
		/^https:\/\/rehov\.app\/#board=1[\w-]{22}$/u
	);
	await context.clearPermissions();
	await page.evaluate(() => {
		navigator.clipboard.writeText = () => Promise.reject(new Error('blocked'));
	});
	await dialog.getByRole('button', { name: he.copy }).click();
	await expect(dialog.getByText(he.blocked)).toBeVisible();
});

const failing = (url: URL) => boardCode([url.pathname]).length > 0;

test('a run link and a board link both work in one tab', async ({ page }) => {
	const database = boardsDatabase();
	const link = await boardWith(database, ['דנה']);
	await play(page, database);
	await follow(page, '#run=1J9WA');
	await expect(page.getByText('המשחק מהקישור נטען')).toBeVisible();
	await follow(page, link);
	await expect(page.getByRole('dialog', { name: he.titles.join })).toBeVisible();
	await page.getByRole('button', { name: he.close }).click();
	await follow(page, '#run=1J9WA');
	await expect(page.getByText('המשחק מהקישור כבר נמצא כאן')).toBeVisible();
});

test('a board link whose code fails to load is back in the address, and opens after a reload', async ({
	page
}) => {
	const database = boardsDatabase();
	const link = await boardWith(database, ['דנה']);
	await play(page, database);
	await page.route(failing, (route) => route.abort());
	await follow(page, link);
	await expect(page.getByRole('button', { name: 'לא הצלחנו לפתוח את הקישור' })).toBeVisible();
	await expect(page).toHaveURL(`${home}/${link}`);
	await page.unroute(failing);
	await page.reload();
	await expect(page.getByRole('dialog', { name: he.titles.join })).toBeVisible({
		timeout: 15_000
	});
	await expect(page).toHaveURL(`${home}/`);
});

test('on the other address a board link points to rehov.app, with no request', async ({ page }) => {
	const asked = await play(page, boardsDatabase(), 'https://geo-games.pages.dev', madeUp);
	const link = page.getByRole('dialog').getByRole('link', { name: he.thisBoardThere });
	await expect(link).toHaveAttribute('href', `${home}/${madeUp}`);
	await matchesPicture(page, 'board-link-elsewhere.png');
	expect(asked).not.toContain('/api/boards');
});
