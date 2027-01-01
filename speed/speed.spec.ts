import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { promisify } from 'node:util';
import { chromium, expect, test, type Browser, type Page, type TestInfo } from '@playwright/test';
import type { Result } from 'lighthouse';
import { cpuIndex, measure, type Measured } from './measure.ts';
import { areasReady, awake, mapIdle, openKeyboard, pageIdle, settled } from './page.ts';
import { allBut, guesses as cityGuesses, keep, savedGame } from './saved-game.ts';
import { http2Rows, http2Traces, slowLoad, startUp, typedGuess } from './start-up.ts';
import { atLeast, atMost, mean, median, shown, verdict } from './verdict.ts';

const port = 9222;

test('Lighthouse at phone settings', async ({ baseURL }, testInfo) => {
	const output = testInfo.outputPath('lighthouse');
	const browser = await chromium.launch({ args: [`--remote-debugging-port=${port}`] });
	await promisify(execFile)('npx', [
		'lighthouse',
		baseURL ?? '',
		`--port=${port}`,
		'--only-categories=performance,accessibility,best-practices,seo',
		'--output=html',
		'--output=json',
		`--output-path=${output}`,
		'--save-assets',
		'--quiet'
	]).finally(() => browser.close());
	const lhr: Result = JSON.parse(await readFile(`${output}.report.json`, 'utf8'));
	const score = (id: string) => (lhr.categories[id]?.score ?? 0) * 100;
	const audit = (id: string) => lhr.audits[id]?.numericValue ?? Infinity;
	await verdict('Lighthouse at phone settings', [
		atLeast('Accessibility score', score('accessibility'), 100, true),
		atLeast('Best practices score', score('best-practices'), 100, true),
		atLeast('SEO score', score('seo'), 100, true),
		atMost('Cumulative layout shift', audit('cumulative-layout-shift'), 0.01, true),
		atMost('Largest contentful paint (ms)', audit('largest-contentful-paint'), 730, false),
		atLeast('Performance score', score('performance'), 67, true),
		shown('Time to interactive (ms)', audit('interactive')),
		atMost('Total blocking time (ms)', audit('total-blocking-time'), 200, false),
		atMost(
			'Total blocking time, as on a runner with CPU index 2000 (ms)',
			(audit('total-blocking-time') * lhr.environment.benchmarkIndex) / 2000,
			10_000,
			true
		),
		shown('Runner CPU benchmark index', lhr.environment.benchmarkIndex)
	]);
});

const fresh = async (browser: Browser, testInfo: TestInfo) => {
	const context = await browser.newContext(testInfo.project.use);
	const page = await context.newPage();
	const cdp = await context.newCDPSession(page);
	await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
	return page;
};

test.afterEach(async ({ browser }) => {
	await Promise.all(browser.contexts().map((context) => context.close()));
});

const open = async (page: Page) => {
	await page.goto('/');
	await page.evaluate(mapIdle);
	await pageIdle(page);
};

test('start-up on 3 fresh pages with a 4x slower processor', async ({ browser }, testInfo) => {
	test.setTimeout(120_000);
	const runs: number[] = [];
	for (const index of [1, 2, 3])
		runs.push(
			await startUp(await fresh(browser, testInfo), testInfo.outputPath(`trace-${index}.json`))
		);
	await verdict('Start-up, 4x slower processor, 3 fresh pages', [
		shown('Script time until the map is idle, median (ms)', median(runs)),
		...runs.map((run, index) => shown(`Script time, page ${index + 1} (ms)`, run))
	]);
});

const interaction = (scriptLimitMs: number, measured: Measured) => [
	atMost('Script time (ms)', measured.scriptMs, scriptLimitMs, true),
	atMost('Longest task (ms)', measured.longestTaskMs, 200, false),
	shown(
		measured.mapDrew ? 'Until the map is idle again (ms)' : 'Until done, map not redrawn (ms)',
		measured.endMs
	)
];

const guessInTurn = async (page: Page, testInfo: TestInfo, names: string[], plaques: number) => {
	const box = page.getByLabel('שם רחוב');
	const runs: Measured[] = [];
	for (const [index, name] of names.entries()) {
		await box.fill(name);
		const path = testInfo.outputPath(`trace-${index + 1}.json`);
		runs.push(await measure(page, path, () => box.press('Enter')));
		await expect(page.locator('.plaque')).toHaveCount(plaques);
		await pageIdle(page);
	}
	expect(runs.map((run) => run.mapDrew)).toStrictEqual(names.map(() => true));
	return runs;
};

const showDot = async (page: Page) => {
	await page.context().grantPermissions(['geolocation']);
	await page.context().setGeolocation({ longitude: 34.7748, latitude: 32.0809 });
	await page.getByRole('button', { name: 'הצגת המיקום שלי' }).click();
	await expect(page.getByText('הנקודה הכחולה היא אתם')).toBeVisible();
	await page.waitForTimeout(1500);
	await pageIdle(page);
};

for (const { guesses, names, scriptLimitMs, enforced, complete, dot, keyboard } of [
	{
		guesses: '5 guesses in a row',
		names: cityGuesses,
		scriptLimitMs: 340,
		enforced: true,
		complete: [],
		dot: false,
		keyboard: false
	},
	{
		guesses: '5 guesses that each name a street and a beach',
		names: ['פרישמן', 'גורדון', 'בוגרשוב', 'נורדאו', 'ירושלים'],
		scriptLimitMs: 340,
		enforced: false,
		complete: [],
		dot: false,
		keyboard: false
	},
	{
		guesses: '5 guesses that each name a street and a new shore place',
		names: ['גאולה', 'טרומפלדור', 'נמל יפו', 'נמל תל אביב', 'רדינג'],
		scriptLimitMs: 340,
		enforced: false,
		complete: [],
		dot: false,
		keyboard: false
	},
	{
		guesses: '5 guesses that each complete a neighbourhood and wake its area',
		names: ['קדש ברנע', 'רמבה אייזיק', 'סנה משה', 'ארצי יצחק', 'פלומר'],
		scriptLimitMs: 360,
		enforced: true,
		complete: [16, 12, 20, 3, 29],
		dot: false,
		keyboard: false
	},
	{
		guesses: '5 guesses with the location dot shown',
		names: cityGuesses,
		scriptLimitMs: 320,
		enforced: false,
		complete: [],
		dot: true,
		keyboard: false
	},
	{
		guesses: '5 guesses with the phone keyboard open',
		names: cityGuesses,
		scriptLimitMs: 330,
		enforced: true,
		complete: [],
		dot: false,
		keyboard: true
	}
])
	test(`${guesses} with a 4x slower processor`, async ({ browser }, testInfo) => {
		test.setTimeout(120_000);
		const page = await fresh(browser, testInfo);
		if (complete.length > 0) {
			const named = await allBut(complete, names);
			await page.addInitScript(
				(saved) => localStorage.setItem('geo-games:progress', saved),
				JSON.stringify({ named })
			);
		}
		await open(page);
		if (complete.length > 0) {
			await expect(page.getByRole('button', { name: 'שכונות וקו החוף' })).toBeVisible();
			await areasReady(page);
			await pageIdle(page);
			expect(await awake(page, complete)).toEqual([]);
		}
		if (dot) await showDot(page);
		if (keyboard) {
			await openKeyboard(page);
			await settled(page);
			await pageIdle(page);
		}
		await page.evaluate(mapIdle);
		const runs = await guessInTurn(page, testInfo, names, complete.length > 0 ? 1 : 0);
		if (complete.length > 0) expect(await awake(page, complete)).toEqual(complete);
		await expect(page.locator('main.typing')).toHaveCount(keyboard ? 1 : 0);
		const scripts = runs.map((run) => run.scriptMs);
		const updates = runs.map((run) => run.scoreUpdateMs);
		const tasks = runs.map((run) => run.longestTaskMs);
		await verdict(`${guesses}, 4x slower processor`, [
			atMost('Guess to new score, median (ms)', median(updates), 50, enforced),
			atMost('Script time, mean (ms)', mean(scripts), scriptLimitMs, enforced),
			shown('Script time, median (ms)', median(scripts)),
			atMost('Longest task, median (ms)', median(tasks), 200, false),
			...scripts.map((script, index) => shown(`Script time, guess ${index + 1} (ms)`, script)),
			shown('Runner CPU index, 4x slower', await cpuIndex(page))
		]);
	});

test('the first wrong guess with a 4x slower processor', async ({ browser }, testInfo) => {
	const page = await fresh(browser, testInfo);
	await open(page);
	const box = page.getByLabel('שם רחוב');
	await box.fill('אין רחוב כזה');
	const measured = await measure(page, testInfo.outputPath('trace.json'), () => box.press('Enter'));
	await expect(page.locator('form.missed')).toBeVisible();
	await verdict('First wrong guess, 4x slower processor', interaction(140, measured));
});

test('the first guess without its article, with a 4x slower processor', async ({
	browser
}, testInfo) => {
	const page = await fresh(browser, testInfo);
	await open(page);
	const box = page.getByLabel('שם רחוב');
	await box.fill('ירקון');
	const measured = await measure(page, testInfo.outputPath('trace.json'), () => box.press('Enter'));
	expect(measured.mapDrew).toBe(true);
	await verdict('First guess without its article, 4x slower processor', [
		shown('Script time (ms)', measured.scriptMs),
		shown('Longest task (ms)', measured.longestTaskMs),
		shown('Until the map is idle again (ms)', measured.endMs)
	]);
});

test('2 guesses with 2,000 streets named and a 4x slower processor', async ({
	browser,
	request,
	baseURL
}, testInfo) => {
	test.setTimeout(120_000);
	const page = await fresh(browser, testInfo);
	await page.addInitScript(keep, await savedGame(request, baseURL ?? ''));
	await open(page);
	await expect(page.getByRole('status')).toContainText('2,000 מתוך');
	const runs = await guessInTurn(page, testInfo, cityGuesses.slice(0, 2), 0);
	await verdict('2 guesses with 2,000 streets named, 4x slower processor', [
		atMost('Script time, mean (ms)', mean(runs.map((run) => run.scriptMs)), 680, true),
		...runs.flatMap((run, index) => [
			shown(`Script time, guess ${index + 1} (ms)`, run.scriptMs),
			shown(`Guess to new score, guess ${index + 1} (ms)`, run.scoreUpdateMs),
			shown(`Longest task, guess ${index + 1} (ms)`, run.longestTaskMs)
		])
	]);
});

test('switching language with a 4x slower processor', async ({ browser }, testInfo) => {
	const page = await fresh(browser, testInfo);
	await open(page);
	const measured = await measure(page, testInfo.outputPath('trace.json'), () =>
		page.getByRole('button', { name: 'English' }).click()
	);
	await expect(page.getByLabel('Street, beach or port')).toBeVisible();
	await verdict('Language switch, 4x slower processor', interaction(30, measured));
});

test('first drawn map on slow 4G with a 4x slower processor', async ({ browser }, testInfo) => {
	test.setTimeout(120_000);
	const runs = [await slowLoad(browser, testInfo, 1), await slowLoad(browser, testInfo, 2)];
	const typed = await typedGuess(browser, testInfo);
	const times = (mark: string) => runs.map((marks) => marks[mark] ?? Infinity);
	await verdict('First load, slow 4G and 4x slower processor, 2 fresh pages', [
		atMost('First text painted, mean (ms)', mean(times('first-contentful-paint')), 770, true),
		atMost('Largest text painted, mean (ms)', mean(times('largest-contentful-paint')), 760, true),
		atMost('A guess is accepted, mean (ms)', mean(times('can guess')), 3400, true),
		atMost('Map visible with its streets, mean (ms)', mean(times('map visible')), 8290, true),
		...times('map visible').map((ms, index) => shown(`Map visible, page ${index + 1} (ms)`, ms)),
		shown('Usable, mean (ms)', mean(times('usable'))),
		shown('streets.json end, mean (ms)', mean(times('streets end'))),
		shown('Hard mode ready, mean (ms)', mean(times('hard mode ready'))),
		shown('Canvas, mean (ms)', mean(times('canvas'))),
		shown('Usable, page with a typed guess (ms)', typed.usable ?? Infinity),
		shown('Typed guess scored (ms)', typed['guess scored'] ?? Infinity)
	]);
});

test('first drawn map over HTTP/2, slow 4G, 4x slower processor', async ({
	playwright
}, testInfo) => {
	test.setTimeout(120_000);
	const rows = await http2Rows(playwright.chromium, testInfo);
	await verdict('First load over HTTP/2, slow 4G and 4x slower processor', rows);
});

test('the trace of one slow load and of one typed guess over HTTP/2', async ({
	playwright
}, testInfo) => {
	test.setTimeout(90_000);
	await http2Traces(playwright.chromium, testInfo);
});
