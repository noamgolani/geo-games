import type { Page } from '@playwright/test';
import type { Map as CityMap } from 'maplibre-gl';
import { milliseconds } from '../src/lib/tokens.ts';
import type { TraceEvent } from '../tools/speed/script-time.ts';
import { take } from './budget-figures.ts';
import { scriptUntil } from './budget-load.ts';
import { traced } from './page.ts';

type Goal = 'ink done' | 'revealed' | 'picture' | 'moved';

const armStart = (limitMs: number) => {
	performance.clearMarks();
	const kinds = ['keydown', 'pointerdown', 'wheel'];
	const begin = (event: Event) => {
		for (const kind of kinds) removeEventListener(kind, begin, true);
		const mine = performance.mark('interaction start', { detail: event.timeStamp });
		const stamps: number[] = [];
		const tick = (now: number) => {
			stamps.push(now);
			if (performance.getEntriesByName('interaction end').length === 0) requestAnimationFrame(tick);
			else performance.mark('frames', { detail: stamps });
		};
		requestAnimationFrame(tick);
		setTimeout(() => {
			const current = performance.getEntriesByName('interaction start')[0];
			if (current?.startTime === mine.startTime) performance.mark('interaction end');
		}, limitMs);
	};
	for (const kind of kinds) addEventListener(kind, begin, true);
};

const armScore = () => {
	const status = document.querySelector('output');
	const scoring = new MutationObserver(() => {
		scoring.disconnect();
		requestAnimationFrame(() => {
			performance.mark('score');
		});
	});
	if (status) scoring.observe(status, { subtree: true, characterData: true, childList: true });
};

const armInk = () => {
	const map = document.querySelector<HTMLElement & { map: CityMap }>('.map')?.map;
	if (!map || Object.hasOwn(map, 'setPaintProperty')) return;
	const paint = map.setPaintProperty;
	const stamp = (name: string) => {
		map.once('render', () => {
			performance.mark(`${name} seen`);
			requestAnimationFrame(() => {
				performance.mark(name);
			});
		});
	};
	map.setPaintProperty = (...call) => {
		const [layer, name, value] = call;
		const stroke = layer === 'pen' && name === 'line-gradient' && Array.isArray(value);
		const drawnTo = stroke ? Number(value[3]) : 0;
		const marks = new Set(performance.getEntriesByType('mark').map((mark) => mark.name));
		const waiting = drawnTo > 0.01 && marks.has('interaction start');
		if (waiting && !marks.has('ink begun seen')) stamp('ink begun');
		if (waiting && drawnTo === 1 && !marks.has('ink done seen')) stamp('ink done');
		return paint.call(map, ...call);
	};
};

const armRevealed = () => {
	const map = document.querySelector<HTMLElement & { map: CityMap }>('.map')?.map;
	if (!map || Object.hasOwn(map, 'setLayoutProperty')) return;
	const lay = map.setLayoutProperty;
	const whenDrawn = () => {
		let loading = false;
		const shown = () => {
			loading ||= !map.isSourceLoaded('streets');
			if (!loading || !map.isSourceLoaded('streets')) return;
			map.off('render', shown);
			performance.mark('revealed seen');
			requestAnimationFrame(() => {
				performance.mark('revealed');
			});
		};
		map.on('render', shown);
	};
	map.setLayoutProperty = (...call) => {
		const [layer, name, value] = call;
		if (layer === 'revealed' && name === 'visibility' && value === 'visible') whenDrawn();
		return lay.call(map, ...call);
	};
};

const armPicture = () => {
	const showing = new MutationObserver(async () => {
		const picture = document.querySelector<HTMLImageElement>('dialog[open] img');
		if (!picture) return;
		showing.disconnect();
		if (!picture.complete)
			await new Promise((loaded) => {
				picture.addEventListener('load', loaded, { once: true });
			});
		requestAnimationFrame(() => {
			performance.mark('picture');
			performance.mark('interaction end');
		});
	});
	showing.observe(document.body, {
		subtree: true,
		childList: true,
		attributes: true,
		attributeFilter: ['open']
	});
};

const armEnd = (goal: Goal) => {
	const map = document.querySelector<HTMLElement & { map: CityMap }>('.map')?.map;
	const idled = () => {
		const start = performance.getEntriesByName('interaction start')[0]?.startTime ?? Infinity;
		const reached = performance.getEntriesByName(`${goal} seen`).length > 0;
		if (!reached && performance.now() - start < 6000) return;
		map?.off('idle', idled);
		requestAnimationFrame(() => {
			performance.mark('interaction end');
		});
	};
	if (goal !== 'picture') map?.on('idle', idled);
	map?.once('movestart', () => {
		performance.mark('moved seen');
	});
};

const arm = async (page: Page, goal: Goal, limitMs: number) => {
	await page.evaluate(armStart, limitMs);
	if (goal === 'ink done') await page.evaluate(armScore);
	if (goal === 'ink done') await page.evaluate(armInk);
	if (goal === 'revealed') await page.evaluate(armRevealed);
	if (goal === 'picture') await page.evaluate(armPicture);
	await page.evaluate(armEnd, goal);
};

const ended = (page: Page) =>
	page.evaluate(
		() =>
			new Promise<void>((done) => {
				const from = performance.now();
				const check = () => {
					const stopped = performance.getEntriesByName('frames').length > 0;
					if (stopped || performance.now() - from > 30_000) done();
					else setTimeout(check, 50);
				};
				check();
			})
	);

const marked = (page: Page) =>
	page.evaluate(() => {
		const marks = performance
			.getEntriesByType('mark')
			.filter((entry) => entry instanceof PerformanceMark);
		const detail = (name: string) => marks.find((mark) => mark.name === name)?.detail;
		const tokens = getComputedStyle(document.querySelector('.map') ?? document.body);
		const at: Record<string, number | undefined> = Object.fromEntries(
			marks.toReversed().map((mark) => [mark.name, mark.startTime])
		);
		const stamps: number[] = detail('frames') ?? [];
		return {
			at,
			stamps,
			start: Number(detail('interaction start')),
			fly: tokens.getPropertyValue('--duration-fly').trim(),
			draw: tokens.getPropertyValue('--duration-draw').trim()
		};
	});

const outcome = async (page: Page, goal: Goal, events: TraceEvent[]) => {
	const { at, stamps, start, fly, draw } = await marked(page);
	const until = at[goal] ?? at['interaction end'] ?? Infinity;
	const counted = stamps.filter((stamp) => stamp <= until);
	const frames = counted.slice(1).map((stamp, index) => stamp - (counted[index] ?? stamp));
	const since = (name: string) => (at[name] === undefined ? undefined : at[name] - start);
	const flew = at['moved seen'] === undefined ? 0 : 1;
	const scriptMs = scriptUntil(events, 'interaction start', 'interaction end');
	return {
		since,
		flew,
		designedMs: milliseconds(draw) + flew * milliseconds(fly),
		scriptMs,
		frames: frames.length,
		longFrames: frames.filter((frame) => frame > 50).length,
		longestFrame: Math.max(0, ...frames),
		meanFrame:
			frames.length > 0 ? frames.reduce((sum, frame) => sum + frame, 0) / frames.length : 0,
		scriptPerFrame:
			scriptMs === undefined || frames.length === 0 ? undefined : scriptMs / frames.length
	};
};

export type Outcome = Awaited<ReturnType<typeof outcome>>;

export const measure = async (
	page: Page,
	goal: Goal,
	limitMs: number,
	act: () => Promise<void>
) => {
	await arm(page, goal, limitMs);
	const events = await traced(page, undefined, async () => {
		await act();
		await ended(page);
	});
	return outcome(page, goal, events);
};

export const takeGuess = (title: string, run: Outcome) => {
	const full = run.since('ink done');
	take(`${title}: Enter to the new score (ms)`, run.since('score'));
	take(`${title}: Enter to the first ink of the stroke (ms)`, run.since('ink begun'));
	take(`${title}: Enter to the street fully in ink (ms)`, full);
	take(
		`${title}: Enter to full ink, beyond the designed animation (ms)`,
		full === undefined ? undefined : full - run.designedMs
	);
	take(`${title}: Enter to the map idle again (ms)`, run.since('interaction end'));
	take(`${title}: script time (ms)`, run.scriptMs);
	take(`${title}: the camera flew (1 yes, 0 no)`, run.flew);
	take(`${title}: frames until full ink`, run.frames);
	take(`${title}: frames over 50 ms until full ink`, run.longFrames);
	take(`${title}: longest frame until full ink (ms)`, run.longestFrame);
};

export const takeClick = (title: string, goal: 'revealed' | 'picture', run: Outcome) => {
	const what = goal === 'picture' ? 'the picture shown' : 'all streets drawn';
	take(`${title}: click to ${what} (ms)`, run.since(goal));
	take(`${title}: click to done (ms)`, run.since('interaction end'));
	take(`${title}: script time (ms)`, run.scriptMs);
	take(`${title}: frames over 50 ms`, run.longFrames);
	take(`${title}: longest frame (ms)`, run.longestFrame);
};

export const takeGesture = (title: string, run: Outcome) => {
	take(`${title}: until the map is idle (ms)`, run.since('interaction end'));
	take(`${title}: frames`, run.frames);
	take(`${title}: frames over 50 ms`, run.longFrames);
	take(`${title}: longest frame (ms)`, run.longestFrame);
	take(`${title}: mean frame (ms)`, run.meanFrame);
	take(`${title}: script time per frame (ms)`, run.scriptPerFrame);
};
