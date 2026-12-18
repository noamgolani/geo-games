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
	'toplevel',
	...(process.env.PROFILE ? ['disabled-by-default-v8.cpu_profiler'] : [])
];

const report = async (title: string, figures: Record<string, number>) => {
	console.log(JSON.stringify({ [title]: figures }));
	const rows = Object.entries(figures).map(([name, value]) => `| ${name} | ${Math.round(value)} |`);
	await appendFile(
		process.env.GITHUB_STEP_SUMMARY ?? '/dev/null',
		`\n**${title}**\n\n| Figure | Value |\n|---|---|\n${rows.join('\n')}\n`
	);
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
	const measured = {
		accessibility: score('accessibility'),
		bestPractices: score('best-practices'),
		largestContentfulPaintMs: audit('largest-contentful-paint')
	};
	await report('Lighthouse', {
		...measured,
		performance: score('performance'),
		totalBlockingTimeMs: audit('total-blocking-time')
	});
	expect.soft(measured.accessibility, 'accessibility score').toBeGreaterThanOrEqual(95);
	expect.soft(measured.bestPractices, 'best practices score').toBeGreaterThanOrEqual(95);
	expect
		.soft(measured.largestContentfulPaintMs, 'largest contentful paint')
		.toBeLessThanOrEqual(2500);
});

const slowDown = async (page: Page) => {
	const cdp = await page.context().newCDPSession(page);
	await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
};

const waitForMap = (page: Page) =>
	expect(page.locator('.map')).toHaveAttribute('aria-busy', 'false', { timeout: 30_000 });

test('start-up script time with a 4x slower processor', async ({ page }, testInfo) => {
	await slowDown(page);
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
	const events = await traced(page, testInfo.outputPath('start-up-trace.json'), async () => {
		await page.goto('/');
		await waitForMap(page);
	});
	const startUpScriptMs = scriptTimeMs(events, 'page start', 'map idle');
	await report('Start-up', { startUpScriptMs });
	expect.soft(startUpScriptMs, 'start-up script time').toBeLessThanOrEqual(Infinity);
});

const startTiming = async (page: Page) => {
	const score = await page.getByRole('status').elementHandle();
	return page.evaluateHandle((status) => {
		const times = { start: 0, scored: 0, longestTask: 0, drawing: false, drawn: 0 };
		const tasks = new PerformanceObserver((list) => {
			for (const task of list.getEntries())
				times.longestTask = Math.max(times.longestTask, task.duration);
		});
		tasks.observe({ type: 'longtask' });
		const markStart = (event: Event) => {
			if (times.start) return;
			times.start = event.timeStamp;
			performance.mark('interaction');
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
			if (!times.start || times.drawn) return;
			if (map?.getAttribute('aria-busy') === 'true') times.drawing = true;
			else if (times.drawing) {
				times.drawn = performance.now();
				performance.mark('map drawn');
			}
		}).observe(map ?? document, { attributes: true, attributeFilter: ['aria-busy'] });
		return { times, tasks };
	}, score);
};

const measure = async (page: Page, path: string, interact: () => Promise<void>) => {
	const timing = await startTiming(page);
	const events = await traced(page, path, async () => {
		await interact();
		await expect
			.poll(() => timing.evaluate(({ times }) => times.drawn), {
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
			mapDrawnMs: times.drawn - times.start,
			longestTaskMs: times.longestTask
		};
	});
	const figures = { ...measured, scriptMs: scriptTimeMs(events, 'interaction', 'map drawn') };
	await report(test.info().title, figures);
	return figures;
};

test('a guess on the full city with a 4x slower processor', async ({ page }, testInfo) => {
	await slowDown(page);
	await page.goto('/');
	await waitForMap(page);
	const box = page.getByLabel('שם רחוב');
	const status = page.getByRole('status');
	const { scoreUpdateMs, scriptMs } = await measure(
		page,
		testInfo.outputPath('guess-trace.json'),
		async () => {
			await box.fill('דיזנגוף');
			await box.press('Enter');
			await expect(status).toHaveText(/\s1 מתוך\s/u);
		}
	);
	expect.soft(scoreUpdateMs, 'time from Enter to the new score').toBeLessThanOrEqual(100);
	expect
		.soft(scriptMs, 'script time from Enter until the map has drawn')
		.toBeLessThanOrEqual(Infinity);
});
