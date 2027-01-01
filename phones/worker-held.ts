import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import type { BoardsSite } from './boards-site.ts';
import type { Phone } from './phone.ts';
import { countRequests, type Visit } from './requests.ts';

export const cases = {
	E: 'main, end of the worker file held back 1.5 s',
	F: 'main + fix, held back',
	G: '#270 + fix, held back',
	H: '#270 + fix, not held back'
} as const;

export type Case = keyof typeof cases;

const letters = ['E', 'F', 'G', 'H'] as const;

export const tellTheCase = (which: Case) => `{
	window.workerCase = '${which}';
	window.workerStarts = [];
	window.workerLoads = [];
	document.addEventListener(
		'load',
		({ target }) => {
			if (String(target.href).includes('/workers/'))
				window.workerLoads.push(performance.timeOrigin + performance.now());
		},
		true
	);
	window.Worker = class extends Worker {
		constructor(...settings) {
			window.workerStarts.push(performance.timeOrigin + performance.now());
			super(...settings);
		}
	};
}`;

declare global {
	interface Window {
		workerCase?: string;
		workerStarts?: number[];
		workerLoads?: number[];
	}
}

export const visitFor = (which: Case, round: number): Visit => {
	if (which !== 'H') return 'held';
	return round % 2 === 1 ? 'during' : 'after';
};

const inThePage = () => ({
	case: window.workerCase,
	starts: window.workerStarts ?? [],
	loads: window.workerLoads ?? [],
	downloads: performance
		.getEntriesByType('resource')
		.filter((entry) => entry instanceof PerformanceResourceTiming)
		.filter(({ name }) => name.includes('/workers/'))
		.map(({ startTime, responseEnd, transferSize, initiatorType }) => ({
			asked: performance.timeOrigin + startTime,
			received: performance.timeOrigin + responseEnd,
			transferSize,
			initiatorType
		}))
});

type InThePage = ReturnType<typeof inThePage>;
type Seen = ReturnType<typeof countRequests>['seen'][Visit];

export type Row = {
	which: Case;
	round: number;
	visit: Visit;
	page?: InThePage;
	seen: Seen;
	failed?: string;
};

const after = (start: number | undefined, moment: number | undefined) =>
	start === undefined || moment === undefined || !Number.isFinite(moment)
		? 'not seen'
		: String(Math.round(moment - start));

const startedAfter = (page: InThePage | undefined) => {
	const [received, started] = [page?.downloads[0]?.received, page?.starts[0]];
	if (received === undefined || started === undefined) return 'not seen';
	return started >= received ? 'yes' : 'no';
};

export const cells = ({ which, round, visit, page, seen, failed }: Row) => {
	const requests = seen.files.worker ?? [];
	const start = requests[0]?.asked;
	const data = [...(seen.files.trees ?? []), ...(seen.files.areas ?? [])];
	return [
		which,
		`${round} ${visit}`,
		after(start, page?.downloads[0]?.received),
		after(start, page?.starts[0]),
		startedAfter(page),
		after(page?.loads[0], page?.starts[0]),
		after(start, data.length > 0 ? Math.min(...data.map(({ asked }) => asked)) : undefined),
		String(requests.length),
		requests
			.slice(1)
			.map(({ asked, origin }) => `+${after(start, asked)} (Origin: ${origin})`)
			.join(', ') || 'none',
		failed ?? ''
	];
};

const heads = [
	'Case',
	'Visit',
	'Page had the worker file',
	'Worker started',
	'Started after the file arrived',
	'From load event to worker start',
	'Map asked for its first data',
	'Worker requests',
	'Later worker requests',
	'Failed'
];

const line = (parts: string[]) => `| ${parts.join(' | ')} |`;

export const table = (rows: Row[]) =>
	[
		'Times are milliseconds after the server was first asked for the worker file (its early download).',
		'',
		...letters.map((letter) => `- ${letter}: ${cases[letter]}`),
		'',
		line(heads),
		line(heads.map(() => '---')),
		...rows
			.toSorted((one, other) => one.which.localeCompare(other.which) || one.round - other.round)
			.map((row) => line(cells(row))),
		''
	].join('\n');

export const workerHeld = (answer: BoardsSite['answer']) => {
	const open = new Map<string, ReturnType<typeof countRequests>>();
	return {
		answer: (path: string, body?: string, headers?: Record<string, string>) =>
			(open.get(path.split('/')[1] ?? '')?.answer ?? answer)(path, body, headers),
		prove: async (phone: Pick<Phone, 'open' | 'run'>, rounds = 6, minutes = 7) => {
			const rows: Row[] = [];
			const end = Date.now() + minutes * 60_000;
			mkdirSync('phones/results', { recursive: true });
			for (let round = 1; round <= rounds && Date.now() < end; round += 1)
				for (const offset of letters.keys()) {
					const which = letters[(round - 1 + offset) % letters.length] ?? 'E';
					const visit = visitFor(which, round);
					const folder = `${which}${round}`;
					const counted = countRequests(answer, 1000, {
						folder: `/${folder}`,
						script: tellTheCase(which)
					});
					open.set(folder, counted);
					const row: Row = { which, round, visit, seen: counted.seen[visit] };
					try {
						await phone.open(`${folder}/${visit}/`);
						const faults = await counted.faults(visit, 30);
						row.page = await phone.run(inThePage);
						const others = faults.filter(
							(fault) => !/worker (?:was asked for|did not start)/u.test(fault)
						);
						if (row.page.case !== which) others.push(`the page played case ${row.page.case}`);
						if (others.length > 0) row.failed = others.join('; ');
					} catch (error) {
						row.failed = String(error);
					}
					rows.push(row);
					console.log(new Date().toISOString(), line(cells(row)));
					writeFileSync('phones/results/worker-held.json', JSON.stringify(rows, null, '\t'));
					writeFileSync('phones/results/worker-held.md', table(rows));
				}
			console.log(table(rows));
			if (process.env.GITHUB_STEP_SUMMARY)
				appendFileSync(process.env.GITHUB_STEP_SUMMARY, table(rows));
			const failed = rows.filter((row) => row.failed).length;
			const missing = rounds * letters.length - rows.length;
			if (failed + missing > 0)
				throw new Error(`${failed} visits failed and ${missing} were not made; see the table`);
		}
	};
};
