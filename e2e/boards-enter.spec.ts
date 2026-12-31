import { expect, type Page, test } from '@playwright/test';
import { en, he } from '../src/lib/boards-strings.ts';
import {
	boardCode,
	boardsDatabase,
	boardWith,
	home,
	keepSecret,
	openBoards,
	play
} from './boards-play.ts';
import { guessStreet, matchesPicture } from './play.ts';

const both = [
	{ locale: 'he-IL', words: he, entry: 'לוח חברים', nickname: 'Maya B', suffix: '' },
	{
		locale: 'en-US',
		words: en,
		entry: 'Friends board',
		nickname: 'סבתא של איתי',
		suffix: '-english'
	}
];

const madeUp = `#board=1${'A'.repeat(22)}`;

const withShareSheet = (page: Page) =>
	page.addInitScript(() => {
		Object.defineProperty(navigator, 'share', {
			configurable: true,
			value: ({ url }: ShareData) => {
				document.documentElement.dataset.shared = url;
				return Promise.resolve();
			}
		});
	});

type Said = { boards?: boolean; members?: number; refused?: string };

const serverSays = async (page: Page, answer: Said, status = 200) => {
	await page.unroute('**/api/boards');
	await page.route('**/api/boards', (route) => route.fulfill({ status, json: answer }));
};

const follow = (page: Page, link: string) =>
	page.evaluate((hash) => {
		location.hash = hash;
	}, link);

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
				await dialog.getByRole('button', { name: words.title }).click();
				await expect(dialog.getByRole('listitem')).toHaveCount(1);
			});
		});

for (const { locale, words, nickname, suffix } of both)
	for (const width of widths)
		test.describe(`joining in ${locale} at ${width} pixels`, () => {
			test.use({ locale, viewport: { width, height: 740 } });

			test('a link is joined with a nickname, and the board is in the list', async ({ page }) => {
				const database = boardsDatabase();
				const link = await boardWith(database, ['דנה', 'Maya']);
				await play(page, database, home, link);
				const dialog = page.getByRole('dialog', { name: words.titles.join });
				await expect(dialog.getByText(words.members(3))).toBeVisible();
				await expect(page).toHaveURL(`${home}/`);
				await matchesPicture(page, `board-join-${width}${suffix}.png`);
				await dialog.getByRole('button', { name: words.keep }).click();
				await expect(dialog.getByText(words.kept[0] ?? '')).toBeVisible();
				await matchesPicture(page, `board-join-kept-${width}${suffix}.png`);
				const box = dialog.getByRole('textbox', { name: words.nickname });
				await box.fill('maya');
				await box.press('Enter');
				await expect(dialog.getByText(words.lines.taken)).toBeVisible();
				await expect(box).toHaveValue('maya');
				await matchesPicture(page, `board-taken-${width}${suffix}.png`);
				await box.fill(nickname);
				await matchesPicture(page, `board-nickname-${width}${suffix}.png`);
				await box.press('Enter');
				const list = page.getByRole('dialog', { name: words.title });
				await expect(list.getByText(words.joined)).toBeVisible();
				await expect(list.getByRole('listitem')).toHaveCount(1);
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
	});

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

		test('a curly apostrophe, no connection and a device that cannot save', async ({
			page,
			context
		}) => {
			const asked = await play(page);
			await openBoards(page, entry);
			const dialog = page.getByRole('dialog');
			await dialog.getByRole('button', { name: words.start }).click();
			const box = dialog.getByRole('textbox');
			await box.fill('O’Neil');
			await box.press('Enter');
			await expect(dialog.getByText(words.lines.nickname)).toBeVisible();
			await matchesPicture(page, `board-refused-nickname${suffix}.png`);
			await box.fill("O'Neil");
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

test('a link to a board the player is in goes to the list without asking', async ({ page }) => {
	const database = boardsDatabase();
	const link = await boardWith(database, ['דנה']);
	await keepSecret(page);
	await play(page, database, home, link);
	const list = page.getByRole('dialog', { name: he.title });
	await expect(list.getByRole('listitem')).toHaveText('דנה');
	await expect(list.getByRole('textbox')).toHaveCount(0);
	await expect(list.getByText(he.joined)).toHaveCount(0);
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
	await expect(dialog.getByRole('button')).toHaveText([he.copy, he.title]);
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
