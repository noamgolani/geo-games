import { execFileSync } from 'node:child_process';
import type { BrowserType, TestInfo } from '@playwright/test';
import { loadTrace } from '../tools/speed/load-trace.ts';
import { files, firstMarks } from './budget-load.ts';
import { type Build, guessVisit, marked, overHttp2, slowedRate, timeline } from './guess-visit.ts';
import { traced } from './page.ts';
import { mean, shown } from './verdict.ts';

const rounds = 10;
const tracedPages = 2;
const sides = ['before', 'after'] as const;

type Side = (typeof sides)[number];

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

type Guess = Awaited<ReturnType<typeof timedGuess>>;

export const middle = (times: number[]) => {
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
