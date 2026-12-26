import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { promisify } from 'node:util';
import { chromium, expect, test, type Browser, type Page, type TestInfo } from '@playwright/test';
import type { Result } from 'lighthouse';
import { scriptTimeMs, type TraceEvent } from '../tools/speed/script-time.ts';
import { atLeast, atMost, mean, median, shown, verdict } from './verdict.ts';

const port = 9222;

const categories = [
	'devtools.timeline',
	'v8.execute',
	'blink.user_timing',
	'gpu',
	'cc',
	'toplevel'
];

const traced = async (page: Page, path: string, act: () => Promise<void>) => {
	const browser = page.context().browser();
	await browser?.startTracing(page, { categories, path });
	await act();
	const trace: { traceEvents: TraceEvent[] } = JSON.parse(String(await browser?.stopTracing()));
	return trace.traceEvents;
};

test('Lighthouse at phone settings', async ({ baseURL }, testInfo) => {
	const output = testInfo.outputPath('lighthouse');
	const browser = await chromium.launch({ args: [`--remote-debugging-port=${port}`] });
	await promisify(execFile)('npx', [
		'lighthouse',
		baseURL ?? '',
		`--port=${port}`,
		'--only-categories=performance,accessibility,best-practices',
		'--output=html',
		'--output=json',
		`--output-path=${output}`,
		'--quiet'
	]).finally(() => browser.close());
	const lhr: Result = JSON.parse(await readFile(`${output}.report.json`, 'utf8'));
	const score = (id: string) => (lhr.categories[id]?.score ?? 0) * 100;
	const audit = (id: string) => lhr.audits[id]?.numericValue ?? Infinity;
	await verdict('Lighthouse at phone settings', [
		atLeast('Accessibility score', score('accessibility'), 95, true),
		atLeast('Best practices score', score('best-practices'), 95, true),
		atMost('Largest contentful paint (ms)', audit('largest-contentful-paint'), 2500, true),
		atLeast('Performance score', score('performance'), 90, false),
		atMost('Total blocking time (ms)', audit('total-blocking-time'), 200, false),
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

const mapIdle = () =>
	new Promise<void>((done) => {
		const check = () => {
			if (!document.querySelector('.map[aria-busy="false"]')) return;
			observer.disconnect();
			done();
		};
		const observer = new MutationObserver(check);
		observer.observe(document, { subtree: true, attributes: true, attributeFilter: ['aria-busy'] });
		check();
	});

const pageIdle = (page: Page) =>
	page.evaluate(
		() =>
			new Promise((done) => {
				requestIdleCallback(done);
			})
	);

const open = async (page: Page) => {
	await page.goto('/');
	await page.evaluate(mapIdle);
	await pageIdle(page);
};

const startUp = async (page: Page, path: string) => {
	await page.addInitScript(() => {
		performance.mark('page start');
		new MutationObserver((changes, observer) => {
			if (
				changes.some(
					({ target }) => target instanceof Element && target.matches('.map[aria-busy="false"]')
				)
			) {
				performance.mark('map idle');
				observer.disconnect();
			}
		}).observe(document, { subtree: true, attributes: true, attributeFilter: ['aria-busy'] });
	});
	const events = await traced(page, path, async () => {
		await page.goto('/');
		await page.evaluate(mapIdle);
	});
	await page.context().close();
	return scriptTimeMs(events, 'page start', 'map idle');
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

const startTiming = async (page: Page) => {
	const score = await page.getByRole('status').elementHandle();
	return page.evaluateHandle((status) => {
		const times = { start: 0, scored: 0, longestTask: 0, drawing: false, end: 0 };
		const tasks = new PerformanceObserver((list) => {
			for (const task of list.getEntries())
				times.longestTask = Math.max(times.longestTask, task.duration);
		});
		tasks.observe({ type: 'longtask' });
		const map = document.querySelector('.map');
		const scoring = new MutationObserver(() => {
			requestAnimationFrame(() => {
				if (times.start) times.scored ||= performance.now();
			});
		});
		scoring.observe(status ?? document, { subtree: true, characterData: true, childList: true });
		const { promise: done, resolve: ended } = Promise.withResolvers<void>();
		const finish = () => {
			if (times.end) return;
			times.end = performance.now();
			performance.mark('interaction end');
			drawing.disconnect();
			scoring.disconnect();
			ended();
		};
		const drawing = new MutationObserver(() => {
			if (!times.start) return;
			if (map?.getAttribute('aria-busy') === 'true') times.drawing = true;
			else if (times.drawing) finish();
		});
		drawing.observe(map ?? document, { attributes: true, attributeFilter: ['aria-busy'] });
		const markStart = (event: Event) => {
			removeEventListener('keydown', markStart, { capture: true });
			removeEventListener('pointerdown', markStart, { capture: true });
			times.start = event.timeStamp;
			performance.mark('interaction start');
			requestAnimationFrame(() => {
				requestAnimationFrame(() => {
					if (!times.drawing) finish();
				});
			});
		};
		addEventListener('keydown', markStart, { capture: true });
		addEventListener('pointerdown', markStart, { capture: true });
		return { times, tasks, done };
	}, score);
};

const measure = async (page: Page, path: string, act: () => Promise<void>) => {
	const timing = await startTiming(page);
	const events = await traced(page, path, async () => {
		await act();
		await timing.evaluate(({ done }) => done);
	});
	const measured = await timing.evaluate(async ({ times, tasks }) => {
		await new Promise((done) => {
			requestAnimationFrame(() => {
				requestAnimationFrame(done);
			});
		});
		for (const task of tasks.takeRecords())
			times.longestTask = Math.max(times.longestTask, task.duration);
		tasks.disconnect();
		return {
			scoreUpdateMs: times.scored && times.start ? times.scored - times.start : Infinity,
			endMs: times.end - times.start,
			mapDrew: times.drawing,
			longestTaskMs: times.longestTask
		};
	});
	return {
		...measured,
		scriptMs: scriptTimeMs(events, 'interaction start', 'interaction end')
	};
};

type Measured = Awaited<ReturnType<typeof measure>>;

const interaction = (scriptLimitMs: number, measured: Measured) => [
	atMost('Script time (ms)', measured.scriptMs, scriptLimitMs, true),
	atMost('Longest task (ms)', measured.longestTaskMs, 200, false),
	shown(
		measured.mapDrew ? 'Until the map is idle again (ms)' : 'Until done, map not redrawn (ms)',
		measured.endMs
	)
];

for (const { guesses, names, enforced } of [
	{
		guesses: '5 guesses in a row',
		names: ['דיזנגוף', 'אלנבי', 'רוטשילד', 'הירקון', 'אבן גבירול'],
		enforced: true
	},
	{
		guesses: '5 guesses that each name a street and a beach',
		names: ['פרישמן', 'גורדון', 'בוגרשוב', 'נורדאו', 'ירושלים'],
		enforced: false
	}
])
	test(`${guesses} with a 4x slower processor`, async ({ browser }, testInfo) => {
		test.setTimeout(120_000);
		const page = await fresh(browser, testInfo);
		await open(page);
		const box = page.getByLabel('שם רחוב');
		const runs: Measured[] = [];
		for (const [index, name] of names.entries()) {
			await box.fill(name);
			const path = testInfo.outputPath(`trace-${index + 1}.json`);
			runs.push(await measure(page, path, () => box.press('Enter')));
			await pageIdle(page);
		}
		expect(runs.map((run) => run.mapDrew)).toStrictEqual([true, true, true, true, true]);
		const scripts = runs.map((run) => run.scriptMs);
		const updates = runs.map((run) => run.scoreUpdateMs);
		const tasks = runs.map((run) => run.longestTaskMs);
		await verdict(`${guesses}, 4x slower processor`, [
			atMost('Guess to new score, median (ms)', median(updates), 100, enforced),
			atMost('Script time, mean (ms)', mean(scripts), 360, enforced),
			shown('Script time, median (ms)', median(scripts)),
			atMost('Longest task, median (ms)', median(tasks), 200, false),
			...scripts.map((script, index) => shown(`Script time, guess ${index + 1} (ms)`, script))
		]);
	});

const startOver = async (page: Page) => {
	await page.getByRole('button', { name: 'התחלה מחדש' }).click();
	const timing = await startTiming(page);
	await page.getByRole('button', { name: 'למחוק ולהתחיל' }).click();
	await timing.evaluate(({ done }) => done);
	await page.evaluate(mapIdle);
	await pageIdle(page);
};

test('5 reveals in a row with a 4x slower processor', async ({ browser }, testInfo) => {
	test.setTimeout(120_000);
	const page = await fresh(browser, testInfo);
	await open(page);
	const reveal = async (index: number) => {
		await page.getByRole('button', { name: 'הצגת כל הרחובות' }).click();
		const confirm = page.getByRole('button', { name: 'להציג ולסיים' });
		const measured = await measure(page, testInfo.outputPath(`trace-${index}.json`), () =>
			confirm.click()
		);
		await expect(page.locator('p.ended')).toBeFocused();
		await pageIdle(page);
		return measured;
	};
	const first = await reveal(1);
	const runs = [first];
	for (const index of [2, 3, 4, 5]) {
		await startOver(page);
		runs.push(await reveal(index));
	}
	expect(runs.map((run) => run.mapDrew)).toStrictEqual([true, true, true, true, true]);
	await verdict('Reveal, 4x slower processor', [
		...interaction(350, first),
		shown('Script time, median of 5 (ms)', median(runs.map((run) => run.scriptMs))),
		...runs.map((run, index) => shown(`Script time, reveal ${index + 1} (ms)`, run.scriptMs))
	]);
});

test('switching language with a 4x slower processor', async ({ browser }, testInfo) => {
	const page = await fresh(browser, testInfo);
	await open(page);
	const measured = await measure(page, testInfo.outputPath('trace.json'), () =>
		page.getByRole('button', { name: 'English' }).click()
	);
	await expect(page.getByLabel('Street or beach name')).toBeVisible();
	await verdict('Language switch, 4x slower processor', interaction(100, measured));
});
