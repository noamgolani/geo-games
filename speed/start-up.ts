import { execFileSync } from 'node:child_process';
import { statSync } from 'node:fs';
import { join } from 'node:path';
import type { Browser, BrowserType, Page, TestInfo } from '@playwright/test';
import { http2Site } from '../tools/speed/http2-site.ts';
import { loadTrace } from '../tools/speed/load-trace.ts';
import { files, firstMarks, longTasks, open } from './budget-load.ts';
import { traced } from './page.ts';
import { cpuIndex } from './measure.ts';
import { mean, median, shown } from './verdict.ts';

const timeline = async (page: Page) => ({
	marks: await page.evaluate(() =>
		performance
			.getEntriesByType('mark')
			.filter((entry) => entry instanceof PerformanceMark)
			.map(({ name, startTime, detail }) => ({ name, at: startTime, waiting: detail }))
	),
	files: await files(page),
	tasks: await longTasks(page, Infinity)
});

const watchFrames = () => {
	const seen = new Set<string>();
	const mark = (name: string, now: boolean | undefined) => {
		if (!now || seen.has(name)) return;
		seen.add(name);
		performance.mark(name);
	};
	const frame = () => {
		const mode = document.querySelector<HTMLInputElement>('input[type=checkbox]');
		const score = document.querySelector('output')?.textContent ?? '';
		mark('usable', mode?.disabled === false);
		mark('hard mode ready', document.querySelector('.map') !== null);
		mark('guess scored', / [1-9]\d* מתוך /u.test(score));
		mark('canvas', (document.querySelector('canvas')?.width ?? 0) > 0);
		requestAnimationFrame(frame);
	};
	requestAnimationFrame(frame);
};

const marked = (page: Page, name: string) =>
	page.waitForFunction((mark) => performance.getEntriesByName(mark).length > 0, name, {
		timeout: 30_000
	});

const overHttp2 = async <Result>(
	chromium: BrowserType,
	folder: string,
	visit: (browser: Browser, address: string, workers: () => number) => Promise<Result>
) => {
	const site = await http2Site(folder, 'br');
	const browser = await chromium.launch({
		args: [`--ignore-certificate-errors-spki-list=${site.keyHash}`]
	});
	const workers = () => site.asked.filter(({ path }) => path.includes('-gl-worker.')).length;
	try {
		return await visit(browser, site.address, workers);
	} finally {
		await browser.close();
		site.close();
		const protocols = [...new Set(site.asked.map(({ protocol }) => protocol))];
		console.log(JSON.stringify({ folder, protocols, requests: site.asked.length }));
	}
};

const runnerIndex = 1800;
const slowedIndex = 575;
const rounds = 10;
const tracedPages = 2;
const sides = ['before', 'after'] as const;

type Side = (typeof sides)[number];

const typeInPage = (side: Side) => {
	const sendIf = (moment: Side, at: number) => {
		if (moment !== side) return;
		performance.mark('enter sent', { startTime: at });
		performance.mark('enter handled');
		const box = document.querySelector<HTMLInputElement>('#guess');
		if (!box) return;
		box.value = 'דיזנגוף';
		box.dispatchEvent(new Event('input', { bubbles: true }));
		box.form?.requestSubmit();
	};
	const usable = new MutationObserver(() => {
		const mode = document.querySelector<HTMLInputElement>('input[type=checkbox]');
		if (mode?.disabled !== false) return;
		usable.disconnect();
		sendIf('before', performance.now());
	});
	usable.observe(document, { subtree: true, childList: true, attributes: true });
	const unpacked = new MutationObserver(() => {
		if (!document.querySelector('.map')) return;
		unpacked.disconnect();
		performance.mark('shapes unpacked');
		setTimeout(sendIf, 20, 'after', performance.now() + 20);
	});
	unpacked.observe(document, { subtree: true, childList: true });
};

const indexAt = async (browser: Browser, rate: number) => {
	const context = await browser.newContext();
	const page = await context.newPage();
	const cdp = await context.newCDPSession(page);
	await cdp.send('Emulation.setCPUThrottlingRate', { rate });
	const found = await Array.fromAsync([1, 2, 3], () => cpuIndex(page));
	await context.close();
	return median(found);
};

type Build = { name: string; folder: string; browser: Browser; address: string };

const guessVisit = async (
	{ browser, address, folder }: Build,
	testInfo: TestInfo,
	rate: number,
	side: Side
) => {
	const context = await browser.newContext({ ...testInfo.project.use, baseURL: address });
	const page = await open(context, true, rate);
	await page.addInitScript(watchFrames);
	await page.addInitScript(typeInPage, side);
	const asked: { path: string; at: number }[] = [];
	page.on('request', (request) =>
		asked.push({ path: new URL(request.url()).pathname, at: Date.now() })
	);
	return {
		page,
		mapAsked: () =>
			asked
				.filter(
					({ path }) =>
						path.endsWith('.js') &&
						(path.includes('/workers/') || statSync(join(folder, path)).size > 500_000)
				)
				.map(({ path, at }) => ({ path, at: at - (asked[0]?.at ?? 0) })),
		go: async () => {
			await page.goto('/', { waitUntil: 'commit' });
			await marked(page, 'guess scored');
			await marked(page, 'shapes unpacked');
		}
	};
};

const timedGuess = async (
	visit: Awaited<ReturnType<typeof guessVisit>>,
	side: Side,
	label: string
) => {
	await visit.go();
	const marks = await firstMarks(visit.page);
	const streets = (await files(visit.page)).find(({ path }) => path.includes('/streets.'));
	await visit.page.context().close();
	const at = (name: string) => marks[name] ?? Infinity;
	const guess = {
		accepted: at('can guess'),
		sent: at('enter sent'),
		handled: at('enter handled'),
		mapAsked: visit.mapAsked()[0]?.at ?? Infinity,
		streetsEnd: streets?.end ?? Infinity,
		unpacked: at('shapes unpacked'),
		scored: at('guess scored')
	};
	const landed = guess.handled < guess.unpacked ? 'before' : 'after';
	console.log(
		`GUESS ${label} | ${Object.entries(guess)
			.map(([name, time]) => `${name} ${Math.round(time)}`)
			.join(', ')}, meant ${side}, landed ${landed} the shapes`
	);
	return { ...guess, answer: guess.scored - guess.sent, asMeant: landed === side };
};

const tracedGuess = async (build: Build, testInfo: TestInfo, rate: number, side: Side) => {
	const visit = await guessVisit(build, testInfo, rate, side);
	const events = await traced(visit.page, undefined, async () => {
		await visit.go();
		await marked(visit.page, 'canvas');
	});
	const { marks, files: sent } = await timeline(visit.page);
	await visit.page.context().close();
	const lines = [
		...visit.mapAsked().map(({ path, at }) => `map file asked for at ${at}: ${path}`),
		...loadTrace(events, sent, marks, 'can guess', 'guess scored')
	];
	console.log(lines.map((line) => `TRACE ${build.name}, ${side} | ${line}`).join('\n'));
};

const slowedRate = async (browser: Browser) => {
	const index = await indexAt(browser, 1);
	const firstRate = Math.max(1, (4 * index) / runnerIndex);
	const rate = Math.max(1, (firstRate * (await indexAt(browser, firstRate))) / slowedIndex);
	return {
		rate,
		rows: [
			shown('Runner CPU index, not slowed', index),
			shown('Times slower, used', rate),
			shown('Runner CPU index as used, 575 wanted', await indexAt(browser, rate))
		]
	};
};

type Guess = Awaited<ReturnType<typeof timedGuess>>;

const middle = (times: number[]) => {
	const sorted = times.toSorted((a, b) => a - b);
	const half = sorted.length / 2;
	return mean(sorted.slice(Math.ceil(half) - 1, Math.floor(half) + 1));
};

export const sideRows = (side: Side, pairs: { published: Guess; built: Guess }[]) => {
	const alike = pairs.filter(({ published, built }) => published.asMeant && built.asMeant);
	const later = (figure: 'accepted' | 'answer' | 'scored') =>
		shown(
			`Typed ${side} the shapes: ${figure}, this build later than the published files, median of the pairs (ms)`,
			middle(alike.map(({ published, built }) => built[figure] - published[figure]))
		);
	const builds = ['published', 'built'] as const;
	const landed = builds.map((build) =>
		shown(
			`Typed ${side} the shapes: pages that landed there, ${build}, of ${pairs.length}`,
			pairs.filter((pair) => pair[build].asMeant).length
		)
	);
	const times = builds.flatMap((build) =>
		(['accepted', 'answer', 'scored'] as const).map((figure) =>
			shown(
				`Typed ${side} the shapes: ${figure}, ${build}, median (ms)`,
				middle(alike.map((pair) => pair[build][figure]))
			)
		)
	);
	return [later('scored'), later('answer'), later('accepted'), ...landed, ...times];
};

const guessesInTurn = async (published: Build, built: Build, testInfo: TestInfo) => {
	const { rate, rows } = await slowedRate(built.browser);
	const guess = async (build: Build, side: Side, label: string) =>
		timedGuess(
			await guessVisit(build, testInfo, rate, side),
			side,
			`${build.name}, ${side}, ${label}`
		);
	const builds = [published, built];
	await Array.fromAsync(builds, (build) => guess(build, 'before', 'warm-up, not counted'));
	const pairOf = async (side: Side, round: number) => {
		const order = round % 2 === 0 ? builds : builds.toReversed();
		const pair = await Array.fromAsync(order, async (build) => ({
			build,
			guess: await guess(build, side, `page ${round + 1}`)
		}));
		const [first, second] = round % 2 === 0 ? pair : pair.toReversed();
		if (!first || !second) throw new Error('A pair needs a page of each build');
		return { side, published: first.guess, built: second.guess };
	};
	const turns = Array.from({ length: rounds }, (_, round) => round).flatMap((round) =>
		sides.map((side) => ({ side, round }))
	);
	const found = await Array.fromAsync(turns, ({ side, round }) => pairOf(side, round));
	const visits = Array.from({ length: tracedPages }, () => sides).flat();
	await Array.fromAsync(
		visits.flatMap((side) => builds.map((build) => ({ side, build }))),
		({ side, build }) => tracedGuess(build, testInfo, rate, side)
	);
	return [
		...sides.flatMap((side) =>
			sideRows(
				side,
				found.filter((pair) => pair.side === side)
			)
		),
		...rows
	];
};

export const http2Guesses = (chromium: BrowserType, testInfo: TestInfo) => {
	execFileSync('npm', ['run', 'build'], {
		env: { ...process.env, MAP_FILES: 'published', BUILD_TO: 'build-published' },
		stdio: 'ignore'
	});
	return overHttp2(chromium, 'build-published', (publishedBrowser, publishedAddress) =>
		overHttp2(chromium, 'build', (browser, address) =>
			guessesInTurn(
				{
					name: 'published',
					folder: 'build-published',
					browser: publishedBrowser,
					address: publishedAddress
				},
				{ name: 'built', folder: 'build', browser, address },
				testInfo
			)
		)
	);
};
