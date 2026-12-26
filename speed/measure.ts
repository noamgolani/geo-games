import type { Page } from '@playwright/test';
import { scriptTimeMs, type TraceEvent } from '../tools/speed/script-time.ts';

const categories = [
	'devtools.timeline',
	'v8.execute',
	'blink.user_timing',
	'gpu',
	'cc',
	'toplevel'
];

export const traced = async (page: Page, path: string, act: () => Promise<void>) => {
	const browser = page.context().browser();
	await browser?.startTracing(page, { categories, path });
	await act();
	const trace: { traceEvents: TraceEvent[] } = JSON.parse(String(await browser?.stopTracing()));
	return trace.traceEvents;
};

export const startTiming = async (page: Page) => {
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

export const measure = async (page: Page, path: string, act: () => Promise<void>) => {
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

export type Measured = Awaited<ReturnType<typeof measure>>;
