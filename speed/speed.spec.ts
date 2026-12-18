import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { promisify } from 'node:util';
import { chromium, expect, test, type Page } from '@playwright/test';
import type { Result } from 'lighthouse';

const port = 9222;

test('Lighthouse at phone settings', async ({ baseURL }, testInfo) => {
	const report = testInfo.outputPath('lighthouse');
	const browser = await chromium.launch({ args: [`--remote-debugging-port=${port}`] });
	await promisify(execFile)('npx', [
		'lighthouse',
		baseURL ?? '',
		`--port=${port}`,
		'--only-categories=performance,accessibility,best-practices',
		'--output=html',
		'--output=json',
		`--output-path=${report}`,
		'--quiet'
	]).finally(() => browser.close());
	const lhr: Result = JSON.parse(await readFile(`${report}.report.json`, 'utf8'));
	const score = (id: string) => (lhr.categories[id]?.score ?? 0) * 100;
	const audit = (id: string) => lhr.audits[id]?.numericValue ?? Infinity;
	const measured = {
		performance: score('performance'),
		accessibility: score('accessibility'),
		bestPractices: score('best-practices'),
		totalBlockingTimeMs: audit('total-blocking-time'),
		largestContentfulPaintMs: audit('largest-contentful-paint')
	};
	console.log(JSON.stringify(measured));
	expect.soft(measured.performance, 'performance score').toBeGreaterThanOrEqual(90);
	expect.soft(measured.accessibility, 'accessibility score').toBeGreaterThanOrEqual(95);
	expect.soft(measured.bestPractices, 'best practices score').toBeGreaterThanOrEqual(95);
	expect.soft(measured.totalBlockingTimeMs, 'total blocking time').toBeLessThanOrEqual(200);
	expect
		.soft(measured.largestContentfulPaintMs, 'largest contentful paint')
		.toBeLessThanOrEqual(2500);
});

const openWithSlowProcessor = async (page: Page) => {
	const cdp = await page.context().newCDPSession(page);
	await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
	await page.goto('/');
	await expect(page.locator('.map')).toHaveAttribute('aria-busy', 'false', { timeout: 30_000 });
};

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
			times.start ||= event.timeStamp;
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
			if (!times.start) return;
			if (map?.getAttribute('aria-busy') === 'true') times.drawing = true;
			else if (times.drawing) times.drawn ||= performance.now();
		}).observe(map ?? document, { attributes: true, attributeFilter: ['aria-busy'] });
		return { times, tasks };
	}, score);
};

const measure = async (page: Page, interact: () => Promise<void>) => {
	const timing = await startTiming(page);
	await interact();
	await expect
		.poll(() => timing.evaluate(({ times }) => times.drawn), {
			message: 'the map finished drawing after the interaction',
			timeout: 15_000
		})
		.toBeGreaterThan(0);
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
	console.log(JSON.stringify(measured));
	return measured;
};

test('a guess on the full city with a 4x slower processor', async ({ page }) => {
	await openWithSlowProcessor(page);
	const box = page.getByLabel('שם רחוב');
	const status = page.getByRole('status');
	const { scoreUpdateMs, longestTaskMs } = await measure(page, async () => {
		await box.fill('דיזנגוף');
		await box.press('Enter');
		await expect(status).toHaveText(/\s1 מתוך\s/u);
	});
	expect.soft(scoreUpdateMs, 'time from Enter to the new score').toBeLessThanOrEqual(100);
	expect.soft(longestTaskMs, 'longest task').toBeLessThanOrEqual(200);
});
