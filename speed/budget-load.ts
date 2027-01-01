import type { BrowserContext, Page } from '@playwright/test';
import type { Map as CityMap } from 'maplibre-gl';
import { scriptTimeMs, type TraceEvent } from '../tools/speed/script-time.ts';
import { take } from './budget-figures.ts';
import { traced } from './page.ts';

export const site = process.env.BUDGET_SITE ?? '';

const slow4g = {
	offline: false,
	latency: 562.5,
	downloadThroughput: (1.6 * 1024 * 1024 * 0.9) / 8,
	uploadThroughput: (750 * 1024 * 0.9) / 8
};

const watchPage = () => {
	performance.mark('page start');
	const seen = { guess: false, idle: false };
	new MutationObserver(() => {
		if (!seen.guess && document.querySelector('.mode input:enabled')) {
			seen.guess = true;
			performance.mark('can guess');
		}
		if (!seen.idle && document.querySelector('.map[aria-busy="false"]')) {
			seen.idle = true;
			performance.mark('map idle');
		}
	}).observe(document, {
		subtree: true,
		childList: true,
		attributes: true,
		attributeFilter: ['aria-busy', 'disabled']
	});
};

const watchMap = () => {
	Object.defineProperty(HTMLElement.prototype, 'map', {
		configurable: true,
		get: () => null,
		set(this: HTMLElement, map: CityMap) {
			Object.defineProperty(this, 'map', { value: map, configurable: true, writable: true });
			if (!this.classList.contains('map')) return;
			let inking = false;
			const sample = () => {
				inking ||= !map.isSourceLoaded('named');
			};
			const inked = () => {
				sample();
				if (!inking || !map.isSourceLoaded('named')) return;
				map.off('render', inked);
				requestAnimationFrame(() => {
					performance.mark('ink shown');
				});
			};
			const sources = ['streets', 'named', 'pen', 'ground', 'beach', 'marks', 'areas', 'stamps'];
			const frame = () => {
				const waiting = sources.filter((id) => map.getSource(id) && !map.isSourceLoaded(id));
				performance.mark('map frame', { detail: waiting });
			};
			map.on('render', frame);
			map.once('style.load', () => performance.mark('map style ready'));
			map.once('load', () => {
				map.off('render', frame);
				requestAnimationFrame(() => {
					performance.mark('map visible');
				});
				map.on('sourcedataloading', sample);
				map.on('sourcedata', sample);
				map.on('render', inked);
			});
			map.on('idle', () => {
				performance.mark('map idle');
				const landmarks = performance
					.getEntriesByType('resource')
					.some((entry) => entry.name.includes('/landmarks.'));
				if (this.classList.contains('sea') && landmarks) performance.mark('all drawn');
			});
		}
	});
};

export const open = async (context: BrowserContext, slowNetwork: boolean, rate = 4) => {
	const page = await context.newPage();
	page.setDefaultTimeout(20_000);
	const cdp = await context.newCDPSession(page);
	await cdp.send('Emulation.setCPUThrottlingRate', { rate });
	if (slowNetwork) {
		await cdp.send('Network.enable');
		await cdp.send('Network.emulateNetworkConditions', slow4g);
	}
	await page.addInitScript(watchPage);
	await page.addInitScript(watchMap);
	return page;
};

const drawn = (page: Page) =>
	page.waitForFunction(
		() => {
			const idle = performance.getEntriesByName('map idle')[0]?.startTime ?? Infinity;
			return (
				performance.getEntriesByName('all drawn').length > 0 || performance.now() - idle > 8000
			);
		},
		undefined,
		{ polling: 250, timeout: 90_000 }
	);

export const firstMarks = (page: Page): Promise<Record<string, number | undefined>> =>
	page.evaluate(() =>
		Object.fromEntries(
			[...performance.getEntriesByType('mark'), ...performance.getEntriesByType('paint')]
				.toReversed()
				.map((entry) => [entry.name, entry.startTime])
		)
	);

export const longTasks = (page: Page, end: number) =>
	page.evaluate(
		(before) =>
			new Promise<{ start: number; duration: number }[]>((done) => {
				const seen: PerformanceEntry[] = [];
				const observer = new PerformanceObserver((list) => {
					seen.push(...list.getEntries());
				});
				observer.observe({ type: 'longtask', buffered: true });
				setTimeout(() => {
					observer.disconnect();
					done(
						seen
							.filter((task) => task.startTime < before)
							.map(({ startTime, duration }) => ({ start: startTime, duration }))
					);
				}, 300);
			}),
		end
	);

export const files = (page: Page) =>
	page.evaluate(() =>
		[...performance.getEntriesByType('navigation'), ...performance.getEntriesByType('resource')]
			.filter((entry) => entry instanceof PerformanceResourceTiming)
			.map((entry) => ({
				path: new URL(entry.name).pathname,
				sent: entry.transferSize,
				packed: entry.encodedBodySize,
				size: entry.decodedBodySize,
				asked: Math.round(entry.startTime),
				firstByte: Math.round(entry.responseStart),
				end: Math.round(entry.responseEnd)
			}))
	);

export const scriptUntil = (events: TraceEvent[], from: string, to: string) =>
	events.some((event) => event.name === to) ? scriptTimeMs(events, from, to) : undefined;

export const visit = async (page: Page, tracing: boolean) => {
	const statuses: number[] = [];
	page.on('response', (response) => statuses.push(response.status()));
	const go = async () => {
		await page.goto(site, { timeout: 90_000 });
		try {
			await drawn(page);
		} catch {}
	};
	const events = tracing ? await traced(page, undefined, go) : [];
	if (!tracing) await go();
	const marks = await firstMarks(page);
	return {
		marks,
		tasks: (await longTasks(page, marks['all drawn'] ?? marks['map idle'] ?? Infinity)).map(
			({ duration }) => duration
		),
		files: await files(page),
		answered200: statuses.filter((status) => status === 200).length,
		answered304: statuses.filter((status) => status === 304).length,
		scriptToMap: scriptUntil(events, 'page start', 'map visible'),
		scriptToAll: scriptUntil(events, 'page start', 'all drawn')
	};
};

export type Visit = Awaited<ReturnType<typeof visit>>;

const takeNetwork = (title: string, load: Visit) => {
	const revalidated = load.files.filter((file) => file.sent > 0 && file.sent < file.packed);
	take(`${title}: first byte (ms)`, load.files[0]?.firstByte);
	take(`${title}: requests`, load.files.length);
	take(
		`${title}: requests answered from the cache with no network`,
		load.files.filter((file) => file.sent === 0).length
	);
	take(`${title}: requests revalidated`, revalidated.length);
	take(
		`${title}: bytes transferred`,
		load.files.reduce((sum, file) => sum + file.sent, 0)
	);
	take(`${title}: responses with status 200`, load.answered200);
	take(`${title}: responses with status 304`, load.answered304);
};

export const takeLoad = (title: string, load: Visit, saved: boolean) => {
	take(`${title}: first text painted (ms)`, load.marks['first-contentful-paint']);
	take(`${title}: a guess is accepted (ms)`, load.marks['can guess']);
	take(`${title}: map visible with its streets (ms)`, load.marks['map visible']);
	if (saved) take(`${title}: named streets in ink (ms)`, load.marks['ink shown']);
	take(`${title}: map idle for the first time (ms)`, load.marks['map idle']);
	take(`${title}: coast, parks and landmarks drawn (ms)`, load.marks['all drawn']);
	take(`${title}: script time until the map is visible (ms)`, load.scriptToMap);
	take(`${title}: script time until all is drawn (ms)`, load.scriptToAll);
	take(`${title}: long tasks`, load.tasks.length);
	take(`${title}: longest task (ms)`, Math.max(0, ...load.tasks));
	take(
		`${title}: time blocked by long tasks (ms)`,
		load.tasks.reduce((sum, task) => sum + Math.max(0, task - 50), 0)
	);
	takeNetwork(title, load);
};
