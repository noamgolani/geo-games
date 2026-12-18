import { execFile } from 'node:child_process';
import { appendFile, readFile } from 'node:fs/promises';
import { promisify } from 'node:util';
import { chromium, expect, test, type Page } from '@playwright/test';
import type { Result } from 'lighthouse';
import { scriptTimeMs, type TraceEvent } from '../tools/speed/script-time.ts';

const port = 9222;

const categories = [
	'devtools.timeline',
	'v8.execute',
	'blink.user_timing',
	'gpu',
	'cc',
	'toplevel'
];

type Row = { figure: string; value: number; limit: string; within: boolean; enforced: boolean };

const atMost = (figure: string, value: number, limit: number, enforced: boolean): Row => ({
	figure,
	value,
	limit: `≤ ${limit}`,
	within: value <= limit,
	enforced
});

const atLeast = (figure: string, value: number, limit: number, enforced: boolean): Row => ({
	figure,
	value,
	limit: `≥ ${limit}`,
	within: value >= limit,
	enforced
});

const shown = (figure: string, value: number): Row => ({
	figure,
	value,
	limit: '',
	within: true,
	enforced: false
});

const verdict = async (title: string, rows: Row[]) => {
	console.log(
		JSON.stringify({ [title]: Object.fromEntries(rows.map((row) => [row.figure, row.value])) })
	);
	const lines = rows.map(
		(row) =>
			`| ${row.figure} | ${Math.round(row.value)} | ${row.limit} | ${row.limit && (row.enforced ? 'fails the build' : 'reported only')} | ${row.limit && (row.within ? 'within' : '**over**')} |`
	);
	await appendFile(
		process.env.GITHUB_STEP_SUMMARY ?? '/dev/null',
		`\n### ${title}\n\n| Figure | Value | Limit | Kind | Result |\n|---|---|---|---|---|\n${lines.join('\n')}\n`
	);
	for (const row of rows.filter(({ enforced }) => enforced))
		expect.soft(row.within, `${row.figure}: ${row.value}, limit ${row.limit}`).toBe(true);
};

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
		atMost('Total blocking time (ms)', audit('total-blocking-time'), 200, false)
	]);
});

const open = async (page: Page) => {
	const cdp = await page.context().newCDPSession(page);
	await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
	await page.goto('/');
	await expect(page.locator('.map')).toHaveAttribute('aria-busy', 'false', { timeout: 30_000 });
};

test('start-up with a 4x slower processor', async ({ page }, testInfo) => {
	const cdp = await page.context().newCDPSession(page);
	await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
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
	const events = await traced(page, testInfo.outputPath('trace.json'), async () => {
		await page.goto('/');
		await expect(page.locator('.map')).toHaveAttribute('aria-busy', 'false', {
			timeout: 30_000
		});
	});
	await verdict('Start-up, 4x slower processor', [
		shown('Script time until the map is idle (ms)', scriptTimeMs(events, 'page start', 'map idle'))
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
		const finish = () => {
			times.end ||= performance.now();
			performance.mark('interaction end');
		};
		const markStart = (event: Event) => {
			if (times.start) return;
			times.start = event.timeStamp;
			performance.mark('interaction start');
		};
		addEventListener('keydown', markStart, { capture: true });
		addEventListener('pointerdown', markStart, { capture: true });
		new MutationObserver(() => {
			requestAnimationFrame(() => {
				if (times.start) times.scored ||= performance.now();
			});
		}).observe(status ?? document, {
			subtree: true,
			characterData: true,
			childList: true
		});
		const map = document.querySelector('.map');
		new MutationObserver(() => {
			if (!times.start || times.end) return;
			if (map?.getAttribute('aria-busy') === 'true') times.drawing = true;
			else if (times.drawing) finish();
		}).observe(map ?? document, { attributes: true, attributeFilter: ['aria-busy'] });
		const settle = () =>
			new Promise((done) => {
				requestAnimationFrame(() => {
					requestAnimationFrame(() => {
						if (!times.drawing) finish();
						done(times.drawing);
					});
				});
			});
		return { times, tasks, settle };
	}, score);
};

const measure = async (page: Page, path: string, interact: () => Promise<void>) => {
	const timing = await startTiming(page);
	const events = await traced(page, path, async () => {
		await interact();
		await timing.evaluate(({ settle }) => settle());
		await expect
			.poll(() => timing.evaluate(({ times }) => times.end), {
				message: 'the map finished drawing after the interaction',
				timeout: 15_000
			})
			.toBeGreaterThan(0);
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

const interaction = (scriptLimitMs: number, measured: Awaited<ReturnType<typeof measure>>) => [
	atMost('Script time (ms)', measured.scriptMs, scriptLimitMs, true),
	atMost('Longest task (ms)', measured.longestTaskMs, 200, false),
	shown(
		measured.mapDrew ? 'Until the map is idle again (ms)' : 'Until done, map not redrawn (ms)',
		measured.endMs
	)
];

test('an English first guess with a 4x slower processor', async ({ page }, testInfo) => {
	await open(page);
	const box = page.getByLabel('שם רחוב');
	const measured = await measure(page, testInfo.outputPath('trace.json'), async () => {
		await box.fill('Dizengoff');
		await box.press('Enter');
		await expect(page.getByRole('status')).toHaveText(/\s1 מתוך\s/u);
	});
	await verdict('An English first guess, 4x slower processor', [
		atMost('Guess to new score (ms)', measured.scoreUpdateMs, 100, true),
		...interaction(360, measured)
	]);
});

test('a guess on the full city with a 4x slower processor', async ({ page }, testInfo) => {
	await open(page);
	const box = page.getByLabel('שם רחוב');
	const measured = await measure(page, testInfo.outputPath('trace.json'), async () => {
		await box.fill('דיזנגוף');
		await box.press('Enter');
		await expect(page.getByRole('status')).toHaveText(/\s1 מתוך\s/u);
	});
	await verdict('A guess, 4x slower processor', [
		atMost('Guess to new score (ms)', measured.scoreUpdateMs, 100, true),
		...interaction(360, measured)
	]);
});

test('revealing every street with a 4x slower processor', async ({ page }, testInfo) => {
	await open(page);
	await page.getByRole('button', { name: 'הצגת כל הרחובות' }).click();
	const confirm = page.getByRole('button', { name: 'להציג ולסיים' });
	const measured = await measure(page, testInfo.outputPath('trace.json'), async () => {
		await confirm.click();
		await expect(page.locator('p.ended')).toBeFocused();
	});
	await verdict('Reveal, 4x slower processor', interaction(350, measured));
});

test('switching language with a 4x slower processor', async ({ page }, testInfo) => {
	await open(page);
	const measured = await measure(page, testInfo.outputPath('trace.json'), async () => {
		await page.getByRole('button', { name: 'English' }).click();
		await expect(page.getByLabel('Street name')).toBeVisible();
	});
	await verdict('Language switch, 4x slower processor', interaction(150, measured));
});
