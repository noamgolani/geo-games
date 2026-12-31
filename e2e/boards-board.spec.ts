import { expect, type Page, test } from '@playwright/test';
import type { Member } from '../src/lib/boards-client.ts';
import { contact } from '../src/lib/boards-strings.ts';
import {
	boardsDatabase,
	boardWith,
	both,
	follow,
	home,
	keepRuns,
	keepSecret,
	madeUp,
	openBoards,
	play,
	serverSays
} from './boards-play.ts';
import { matchesPicture } from './play.ts';

const today = new Date().toISOString().slice(0, 10);

const few: Member[] = [
	{ nickname: 'דנה', own: false, day: today, score: [851, 319_700, 97, 48_200] },
	{ nickname: 'שירה', own: true, day: today, score: [0, 0, 0, 0] },
	{ nickname: 'יוסי', own: false, day: '2026-03-08', score: [62, 18_900, 0, 0] },
	{ nickname: 'Maya', own: false, day: '2026-12-01', score: [14, 4300, 0, 0] },
	{ nickname: 'סבתא של איתי', own: false, day: '2026-12-19', score: [1, 260, 1, 260] }
];

const names = ['דנה', 'יוסי', 'Maya', 'גל מהצפון', 'השכנה מהקומה השלישית', 'Dan R', 'נועה 7'];

const fifty: Member[] = Array.from({ length: 50 }, (_, at) => {
	const streets = at < 30 ? 2445 - at * 60 : 60 - at;
	const nickname = `${names[at % names.length]?.slice(0, 17)} ${at}`;
	const score = [
		streets,
		streets * 299,
		at % 3 === 1 ? 0 : streets,
		at % 3 === 1 ? 0 : streets * 90
	];
	return { nickname, own: at === 30, day: '2026-12-01', score };
});

const show = async (page: Page, members: Member[]) => {
	await keepSecret(page);
	await keepRuns(page, 200, 30);
	await play(page);
	await serverSays(page, { boards: true, members });
	await follow(page, madeUp);
	await expect(page.getByRole('dialog').getByRole('row')).toHaveCount(members.length + 1);
	return page.getByRole('dialog');
};

for (const { locale, words, suffix } of both)
	for (const width of [360, 412])
		test.describe(`a board in ${locale} at ${width} pixels`, () => {
			test.use({ locale, viewport: { width, height: 740 } });

			test('a few members with both modes, and the own row marked in words', async ({ page }) => {
				const dialog = await show(page, few);
				const own = dialog.getByRole('row').filter({ hasText: words.you });
				await expect(own).toHaveCount(1);
				await expect(own).toContainText('שירה');
				await expect(own).toContainText('200');
				await expect(dialog.getByRole('row').nth(2)).toContainText('שירה');
				await expect(dialog.getByRole('link', { name: contact })).toHaveAttribute(
					'href',
					`mailto:${contact}`
				);
				await matchesPicture(page, `board-few-${width}${suffix}.png`);
			});

			test('only the player', async ({ page }) => {
				const dialog = await show(page, few.slice(1, 2));
				await expect(dialog.getByRole('link')).toHaveCount(0);
				await matchesPicture(page, `board-alone-${width}${suffix}.png`);
			});

			test('50 members, with the headings in view at the own row', async ({ page }) => {
				const dialog = await show(page, fifty);
				await matchesPicture(page, `board-fifty-${width}${suffix}.png`);
				const own = dialog.getByRole('row').filter({ hasText: words.you });
				await own.evaluate((row) => {
					row.scrollIntoView({ block: 'center' });
				});
				await expect(dialog.getByRole('columnheader', { name: words.normal })).toBeInViewport({
					ratio: 1
				});
				expect(
					await dialog.evaluate((element) => element.scrollWidth - element.clientWidth)
				).toBeLessThanOrEqual(0);
				await matchesPicture(page, `board-fifty-own-${width}${suffix}.png`);
				await dialog.evaluate((element) => {
					element.scrollTop = element.scrollHeight;
				});
				await expect(dialog.getByRole('button', { name: words.leave.open })).toBeInViewport({
					ratio: 1
				});
				await matchesPicture(page, `board-fifty-end-${width}${suffix}.png`);
			});
		});

for (const { locale, words, suffix } of both)
	test.describe(`a board that cannot be shown, in ${locale}`, () => {
		test.use({ locale, viewport: { width: 360, height: 740 } });

		for (const { name, status, line } of [
			{ name: 'busy', status: 429, line: words.lines.busy },
			{ name: 'unreachable', status: 200, line: words.lines.unreachable }
		])
			test(`refreshing a board that is ${name} says so, and trying again brings it back`, async ({
				page
			}) => {
				const dialog = await show(page, few);
				await serverSays(page, {}, status);
				await dialog.getByRole('button', { name: words.refresh }).click();
				await expect(dialog.getByText(line)).toBeVisible();
				await expect(dialog.getByRole('row')).toHaveCount(0);
				await matchesPicture(page, `board-${name}${suffix}.png`);
				await serverSays(page, { boards: true, members: few });
				await dialog.getByRole('button', { name: words.retry }).click();
				await expect(dialog.getByRole('row')).toHaveCount(few.length + 1);
			});

		test('a board that is gone, and a device that is offline', async ({ page, context }) => {
			const dialog = await show(page, few);
			await context.setOffline(true);
			await dialog.getByRole('button', { name: words.refresh }).click();
			await expect(dialog.getByText(words.lines.offline)).toBeVisible();
			await matchesPicture(page, `board-offline${suffix}.png`);
			await context.setOffline(false);
			await serverSays(page, { boards: false, refused: 'gone' }, 403);
			await dialog.getByRole('button', { name: words.retry }).click();
			await expect(dialog.getByText(words.lines.gone)).toBeVisible();
			await matchesPicture(page, `board-gone${suffix}.png`);
			await serverSays(page, {});
			await dialog.getByRole('button', { name: words.titles.list }).click();
			await expect(dialog.getByText(words.lines.unreachable)).toBeVisible();
		});

		test('while a board loads, only that is said', async ({ page }) => {
			await keepSecret(page);
			await play(page);
			await page.route('**/api/boards', () => {});
			await follow(page, madeUp);
			await expect(page.getByRole('dialog').getByText(words.lines.loading)).toBeVisible();
			await matchesPicture(page, `board-loading${suffix}.png`);
		});
	});

test('a board opens from the list, asks again only at a refresh, and its link can be copied', async ({
	page,
	context
}) => {
	await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: home });
	const database = boardsDatabase();
	const link = await boardWith(database, ['דנה']);
	await keepSecret(page);
	const asked = await play(page, database);
	await openBoards(page);
	await page.getByRole('dialog').getByRole('button', { name: 'דנה' }).click();
	const board = page.getByRole('dialog', { name: 'דנה' });
	await expect(board.getByRole('row')).toHaveCount(3);
	const before = asked.filter((path) => path === '/api/boards').length;
	await board.getByRole('button', { name: 'רענון' }).click();
	await expect.poll(() => asked.filter((path) => path === '/api/boards').length).toBe(before + 1);
	await board.getByRole('button', { name: 'העתקת הקישור' }).click();
	await expect(board.getByText('הקישור הועתק.')).toBeVisible();
	expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(`${home}/${link}`);
	await expect(board).not.toContainText('#board');
});
