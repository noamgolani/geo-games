import { test, type Browser, type Page, type TestInfo } from '@playwright/test';
import type { Map as CityMap } from 'maplibre-gl';
import { measure, takeClick, takeGesture, takeGuess } from './budget-act.ts';
import { report, take, tried } from './budget-figures.ts';
import { open, site, takeLoad, visit } from './budget-load.ts';
import { pageIdle } from './page.ts';
import { guesses, keep, savedGame, touchingDizengoff } from './saved-game.ts';

test.skip(site === '', 'BUDGET_SITE holds the address of the site to measure');

test.afterEach(report);

const twoVisits = async (
	browser: Browser,
	testInfo: TestInfo,
	slowNetwork: boolean,
	title: string
) => {
	const context = await browser.newContext(testInfo.project.use);
	const first = await open(context, slowNetwork);
	const cold = await visit(first, !slowNetwork);
	await first.close();
	const second = await open(context, slowNetwork);
	const repeat = await visit(second, !slowNetwork);
	await context.close();
	takeLoad(`Cold load, ${title}`, cold, false);
	takeLoad(`Repeat load, ${title}`, repeat, false);
	return { cold: cold.files, repeat: repeat.files };
};

test('cold and repeat load on slow 4G with a 4x slower processor', async ({
	browser
}, testInfo) => {
	test.setTimeout(420_000);
	for (let run = 0; run < 4; run += 1)
		await tried(`slow load ${run}`, async () => {
			const lists = await twoVisits(browser, testInfo, true, 'slow 4G and 4x slower processor');
			if (run === 0) console.log(JSON.stringify({ files: lists }));
		});
});

test('cold and repeat load with a 4x slower processor only', async ({ browser }, testInfo) => {
	test.setTimeout(300_000);
	for (let run = 0; run < 3; run += 1)
		await tried(`load ${run}`, async () => {
			await twoVisits(browser, testInfo, false, '4x slower processor');
		});
});

const game = async (browser: Browser, testInfo: TestInfo, saved: string) => {
	const context = await browser.newContext(testInfo.project.use);
	if (saved) await context.addInitScript(keep, saved);
	const page = await open(context, false);
	return { context, page };
};

const share = async (page: Page, title: string) => {
	const button = page.getByRole('button', { name: 'שיתוף', exact: true });
	takeClick(title, 'picture', await measure(page, 'picture', 20_000, () => button.click()));
	await page.keyboard.press('Escape');
};

const showAll = async (page: Page, title: string) => {
	await page.getByRole('button', { name: 'הצגת כל הרחובות' }).click();
	const confirm = page.getByRole('button', { name: 'להציג ולסיים' });
	takeClick(title, 'revealed', await measure(page, 'revealed', 20_000, () => confirm.click()));
};

test('a saved game of 2,000 streets: load, share picture and show all streets', async ({
	browser,
	request
}, testInfo) => {
	test.setTimeout(420_000);
	const saved = await savedGame(request, site);
	for (let run = 0; run < 4; run += 1)
		await tried(`saved game ${run}`, async () => {
			const { context, page } = await game(browser, testInfo, saved);
			const load = await visit(page, true);
			takeLoad('Load with 2,000 streets named, 4x slower processor', load, true);
			await pageIdle(page);
			await tried('share', () => share(page, 'Share picture with 2,000 streets named'));
			await tried('show all', () => showAll(page, 'Show all streets with 2,000 named'));
			await context.close();
		});
});

const fiveGuesses = async (page: Page, title: string) => {
	const box = page.getByLabel('שם רחוב');
	for (const street of guesses)
		await tried(`${title} ${street}`, async () => {
			await box.fill(street);
			takeGuess(title, await measure(page, 'ink done', 20_000, () => box.press('Enter')));
			await pageIdle(page);
		});
};

test('5 guesses with few streets named, then the share picture', async ({ browser }, testInfo) => {
	test.setTimeout(300_000);
	const { context, page } = await game(browser, testInfo, '');
	await visit(page, false);
	await pageIdle(page);
	await fiveGuesses(page, 'Guess with few streets named');
	await tried('share', () => share(page, 'Share picture with 5 guesses named'));
	await context.close();
});

test('5 guesses with 2,000 streets named', async ({ browser, request }, testInfo) => {
	test.setTimeout(300_000);
	const { context, page } = await game(browser, testInfo, await savedGame(request, site));
	await visit(page, false);
	await pageIdle(page);
	await fiveGuesses(page, 'Guess with 2,000 streets named');
	await context.close();
});

const submit = (typed: { street: string; switching: boolean }) => {
	const box = document.querySelector<HTMLInputElement>('#guess');
	if (typed.switching) document.querySelector<HTMLInputElement>('.mode input')?.click();
	if (box) box.value = typed.street;
	box?.dispatchEvent(new Event('input', { bubbles: true }));
	dispatchEvent(new KeyboardEvent('keydown'));
	const before = performance.now();
	box?.form?.requestSubmit();
	return performance.now() - before;
};

const hardGuess = async (page: Page, title: string, street: string, switching: boolean) => {
	const call = { ms: 0 };
	const run = await measure(page, 'ink done', 20_000, async () => {
		call.ms = await page.evaluate(submit, { street, switching });
	});
	take(`${title}: time inside the guess call (ms)`, call.ms);
	takeGuess(title, run);
	await pageIdle(page);
};

test('hard mode: the first guess builds the touching relation, later guesses reuse it', async ({
	browser
}, testInfo) => {
	test.setTimeout(420_000);
	for (let run = 0; run < 4; run += 1)
		await tried(`hard mode ${run}`, async () => {
			const { context, page } = await game(browser, testInfo, '');
			await visit(page, false);
			await pageIdle(page);
			await hardGuess(page, 'Hard mode, first guess', 'דיזנגוף', true);
			for (const street of touchingDizengoff)
				await hardGuess(page, 'Hard mode, later guess', street, false);
			await context.close();
		});
});

const lookAt = async (page: Page, zoom: number) => {
	await page.locator('.map').evaluate(
		(element, level) =>
			new Promise<void>((done) => {
				const { map } = element as HTMLElement & { map: CityMap };
				map.once('idle', () => {
					done();
				});
				setTimeout(done, 10_000);
				map.jumpTo({ center: [34.7745, 32.0775], zoom: level });
			}),
		zoom
	);
	await pageIdle(page);
};

const moves = async (page: Page, title: string, kind: 'drag' | 'zoom') => {
	const box = await page.locator('.map').boundingBox();
	const x = (box?.x ?? 0) + (box?.width ?? 0) / 2;
	const y = (box?.y ?? 0) + (box?.height ?? 0) / 2;
	for (const way of [1, -1, 1])
		await tried(title, async () => {
			const run = await measure(page, 'moved', 15_000, async () => {
				await page.mouse.move(x, y);
				if (kind === 'zoom') return page.mouse.wheel(0, -300 * way);
				await page.mouse.down();
				await page.mouse.move(x + 120 * way, y + 120 * way, { steps: 12 });
				return page.mouse.up();
			});
			takeGesture(title, run);
			await pageIdle(page);
		});
};

const panAndZoom = async (page: Page, title: string) => {
	await visit(page, false);
	await pageIdle(page);
	await moves(page, `Zoom step from the whole city, ${title}`, 'zoom');
	await lookAt(page, 13);
	await moves(page, `Drag at zoom 13, ${title}`, 'drag');
	await lookAt(page, 15);
	await moves(page, `Drag at zoom 15, ${title}`, 'drag');
	await moves(page, `Zoom step at zoom 15, ${title}`, 'zoom');
};

test('panning and zooming with no streets named', async ({ browser }, testInfo) => {
	test.setTimeout(300_000);
	const { context, page } = await game(browser, testInfo, '');
	await panAndZoom(page, 'no streets named');
	await context.close();
});

test('panning and zooming with 2,000 streets named', async ({ browser, request }, testInfo) => {
	test.setTimeout(300_000);
	const { context, page } = await game(browser, testInfo, await savedGame(request, site));
	await panAndZoom(page, '2,000 streets named');
	await context.close();
});
