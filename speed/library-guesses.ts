import type { Browser, BrowserType, Page, TestInfo } from '@playwright/test';
import { loadTrace } from '../tools/speed/load-trace.ts';
import { firstMarks } from './budget-load.ts';
import { traced } from './page.ts';
import { guessVisit, overHttp2, slowedRate, timeline } from './guess-visit.ts';
import { middle } from './start-up.ts';
import type { Moment } from './type-in-page.ts';
import { shown } from './verdict.ts';

const rounds = 10;
const moments = [
	{ moment: 'after', mark: 'shapes unpacked', title: 'Quiet, 20 ms after the shapes' },
	{ moment: 'library arrives', mark: 'library arrives', title: 'The map library has arrived' },
	{ moment: 'map is built', mark: 'map is built', title: 'The map is being built' },
	{ moment: 'first frame', mark: 'first frame', title: "The map's first frame" }
] as const satisfies { moment: Moment; mark: string; title: string }[];

type Place = (typeof moments)[number];
type Visitor = (place: Place) => ReturnType<typeof guessVisit>;

type SlowFrame = PerformanceEntry & {
	renderStart: number;
	scripts: {
		startTime: number;
		duration: number;
		invoker: string;
		sourceURL: string;
		sourceFunctionName: string;
	}[];
};

const slowFrames = (page: Page, from: number, to: number) =>
	page.evaluate(
		([sent = 0, scored = 0]) =>
			new Promise<string[]>((done) => {
				const seen: PerformanceEntry[] = [];
				const observer = new PerformanceObserver((list) => {
					seen.push(...list.getEntries());
				});
				observer.observe({ type: 'long-animation-frame', buffered: true });
				setTimeout(() => {
					observer.disconnect();
					done(
						seen
							.filter((entry): entry is SlowFrame => 'scripts' in entry)
							.filter(
								(frame) => frame.startTime < scored && frame.startTime + frame.duration > sent
							)
							.map((frame) => {
								const scripts = frame.scripts.map(
									({ startTime, duration, invoker, sourceURL, sourceFunctionName }) =>
										`${Math.round(startTime)} ${Math.round(duration)} ms ${sourceURL.replace(location.origin, '') || 'no file'} ${sourceFunctionName} (${invoker.replace(location.origin, '')})`
								);
								return `start ${Math.round(frame.startTime)}, length ${Math.round(frame.duration)}, drawing from ${Math.round(frame.renderStart)}: ${scripts.join('; ') || 'no script of 5 ms'}`;
							})
					);
				}, 300);
			}),
		[from, to]
	);

const timed = async (visitor: Visitor, place: Place, round: number) => {
	const visit = await visitor(place);
	await visit.go();
	const marks = await firstMarks(visit.page);
	const at = (name: string) => marks[name] ?? Infinity;
	const [sent, handled, scored] = [at('enter sent'), at('enter handled'), at('guess scored')];
	const frames = await slowFrames(visit.page, sent, scored);
	await visit.page.context().close();
	const landed = moments.findLast(({ mark }) => at(mark) <= sent)?.title ?? 'too early';
	const label = `${place.title}, page ${round + 1}`;
	const passed = moments.map(({ mark }) => `${mark} ${Math.round(at(mark))}`).join(', ');
	console.log(
		[
			`GUESS ${label} | sent ${Math.round(sent)}, handled ${Math.round(handled)}, scored ${Math.round(scored)}, ${passed}, landed: ${landed}`,
			...frames.map((frame) => `FRAME ${label} | ${frame}`)
		].join('\n')
	);
	return {
		place,
		asMeant: landed === place.title,
		waited: handled - sent,
		answer: scored - sent
	};
};

const tracedPage = async (visitor: Visitor, place: Place) => {
	const visit = await visitor(place);
	const events = await traced(visit.page, undefined, visit.go);
	const { marks, files } = await timeline(visit.page);
	await visit.page.context().close();
	const lines = loadTrace(events, files, marks, 'enter sent', 'guess scored');
	console.log(lines.map((line) => `TRACE ${place.title} | ${line}`).join('\n'));
};

const momentRows = (title: string, pages: Awaited<ReturnType<typeof timed>>[]) => {
	const landed = pages.filter(({ asMeant }) => asMeant);
	const answers = landed.map(({ answer }) => answer);
	const waits = landed.map(({ waited }) => waited);
	return [
		shown(`${title}: pages that landed there, of ${pages.length}`, landed.length),
		shown(`${title}: Enter to scored, median (ms)`, middle(answers)),
		shown(`${title}: Enter to scored, best (ms)`, Math.min(...answers)),
		shown(`${title}: Enter to scored, worst (ms)`, Math.max(...answers)),
		shown(`${title}: Enter waits for the page, median (ms)`, middle(waits)),
		shown(`${title}: Enter waits for the page, worst (ms)`, Math.max(...waits))
	];
};

const guessesInTurn = async (browser: Browser, address: string, testInfo: TestInfo) => {
	const { rate, rows } = await slowedRate(browser);
	const visitor: Visitor = ({ moment }) =>
		guessVisit({ name: 'built', folder: 'build', browser, address }, testInfo, rate, moment);
	const warmUp = await visitor(moments[0]);
	await warmUp.go();
	await warmUp.page.context().close();
	const turns = Array.from({ length: rounds }, (_, round) =>
		moments.map((_place, turn) => ({
			round,
			place: moments[(turn + round) % moments.length] ?? moments[0]
		}))
	).flat();
	const pages = await Array.fromAsync(turns, ({ place, round }) => timed(visitor, place, round));
	await Array.fromAsync(moments, (place) => tracedPage(visitor, place));
	return [
		...moments.flatMap((place) =>
			momentRows(
				place.title,
				pages.filter((page) => page.place === place)
			)
		),
		...rows
	];
};

export const libraryGuesses = (chromium: BrowserType, testInfo: TestInfo) =>
	overHttp2(chromium, 'build', (browser, address) => guessesInTurn(browser, address, testInfo));
