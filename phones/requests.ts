import type { ServerResponse } from 'node:http';
import { pipeline } from 'node:stream/promises';
import { setTimeout as wait } from 'node:timers/promises';
import type { BoardsSite } from './boards-site.ts';
import { until } from './phone.ts';

export const visits = ['during', 'after', 'held'] as const;

export type Visit = (typeof visits)[number];

const names = [
	'areas',
	'landmarks',
	'library',
	'neighbourhoods',
	'places',
	'streets',
	'trees',
	'worker'
] as const;

const liveHeaders = {
	'Cache-Control': 'public, max-age=31536000, immutable',
	'Access-Control-Allow-Origin': '*'
};

type Sent = { asked: number; origin: string; bytes: number; ended?: number };

const nameOf = (path: string) =>
	path.includes('/workers/') ? 'worker' : /\/assets\/(\w+)\..+\.json$/u.exec(path)?.[1];

const tellWhenTheGameAsks = (base: string) => `{
	const ask = window.fetch;
	window.fetch = (...request) => {
		if (String(request[0]).includes('/streets.')) ask('${base}/game-asks');
		return ask(...request);
	};
	window.Worker = class extends Worker {
		constructor(...settings) {
			ask('${base}/worker-starts');
			super(...settings);
		}
	};
}`;

const inHalves = (file: Uint8Array<ArrayBuffer>, mayEnd: Promise<void>) =>
	new ReadableStream<Uint8Array<ArrayBuffer>>({
		async start(controller) {
			controller.enqueue(file.subarray(0, file.length / 2));
			await mayEnd;
			controller.enqueue(file.subarray(file.length / 2));
			controller.close();
		}
	});

const visitOf = (base: string) => {
	const start = performance.now();
	return {
		base,
		now: () => Math.round(performance.now() - start),
		seen: {
			gameAsksForStreets: [] as number[],
			workerStarts: [] as number[],
			files: Object.fromEntries(names.map((name) => [name, [] as Sent[]]))
		},
		streetsEnded: Promise.withResolvers<void>(),
		gameAsked: Promise.withResolvers<void>()
	};
};

type Seen = ReturnType<typeof visitOf>['seen'];

export const faultsOf = (visit: Visit, { gameAsksForStreets, workerStarts, files }: Seen) => {
	const [asks] = gameAsksForStreets;
	const ended = files.streets?.[0]?.ended;
	const inOrder =
		visit === 'held' ||
		(asks !== undefined &&
			ended !== undefined &&
			(visit === 'during' ? asks < ended : asks > ended));
	const library = files.library?.[0]?.asked;
	const early = library !== undefined && ended !== undefined && library < ended;
	const [starts] = workerStarts;
	const workerEnded = files.worker?.[0]?.ended;
	const waited = starts !== undefined && workerEnded !== undefined && starts >= workerEnded;
	return [
		...(inOrder
			? []
			: [`${visit}: the game did not ask ${visit} the early download of the streets`]),
		...(early || visit !== 'during'
			? []
			: [`${visit}: the map library was not asked for before the streets had ended`]),
		...(waited ? [] : [`${visit}: the worker did not start after its early download`]),
		...names.flatMap((name) => {
			const sent = files[name] ?? [];
			return [
				...(sent.length === 1
					? []
					: [`${visit}: ${name} was asked for ${sent.length} times, not once`]),
				...(sent.every(({ bytes, ended: end }) => bytes > 0 && end !== undefined)
					? []
					: [`${visit}: ${name} was not sent to its end`])
			];
		})
	];
};

type Visited = ReturnType<typeof visitOf>;

const pageOf = async (base: string, found: Response) => {
	const page = await found.text();
	return new Response(
		page
			.replaceAll('"/_app/', `"${base}/_app/`)
			.replace('</head>', `<script src="${base}/game-asks.js"></script></head>`),
		found
	);
};

const counted = (
	{ now, seen, streetsEnded }: Visited,
	name: string,
	body: Response['body'],
	origin: string
) => {
	const sent: Sent = { asked: now(), origin, bytes: 0 };
	seen.files[name]?.push(sent);
	return body?.pipeThrough(
		new TransformStream<Uint8Array<ArrayBuffer>, Uint8Array<ArrayBuffer>>({
			transform(piece, controller) {
				sent.bytes += piece.length;
				controller.enqueue(piece);
			},
			flush() {
				sent.ended = now();
				if (name === 'streets') streetsEnded.resolve();
			}
		})
	);
};

const signals = ({ base, now, seen, gameAsked }: Visited, path: string) => {
	if (path === '/game-asks.js')
		return new Response(tellWhenTheGameAsks(base), {
			headers: { 'Content-Type': 'text/javascript' }
		});
	if (path === '/worker-starts') seen.workerStarts.push(now());
	else if (path === '/game-asks') {
		seen.gameAsksForStreets.push(now());
		gameAsked.resolve();
	} else return null;
	return new Response(null, { status: 204 });
};

const holdOf = (visit: Visit, name: string | undefined, { gameAsked }: Visited, pause: number) => {
	if (visit === 'during' && name === 'streets') return gameAsked.promise.then(() => wait(pause));
	return visit === 'held' && name === 'worker' ? wait(1.5 * pause) : undefined;
};

const lateStart = async (visit: Visit, path: string, { streetsEnded }: Visited, pause: number) => {
	if (visit === 'after' && path.includes('/nodes/2.'))
		await streetsEnded.promise.then(() => wait(pause));
	if (visit === 'during' && path === '/') await wait(0.6 * pause);
};

export const countRequests = (answer: BoardsSite['answer'], pause = 1000, folder = '') => {
	const visited = {
		during: visitOf(`/${folder}during`),
		after: visitOf(`/${folder}after`),
		held: visitOf(`/${folder}held`)
	};

	const visitAnswer = async (visit: Visit, path: string, origin: string) => {
		const { base } = visited[visit];
		const signal = signals(visited[visit], path);
		if (signal) return signal;
		await lateStart(visit, path, visited[visit], pause);
		const found = await answer(path);
		if (path === '/') return pageOf(base, found);
		if (!path.startsWith('/_app/immutable/')) return found;
		const headers = { ...Object.fromEntries(found.headers), ...liveHeaders };
		const file = await found.bytes();
		const name = nameOf(path) ?? (file.length > 500_000 ? 'library' : undefined);
		const hold = holdOf(visit, name, visited[visit], pause);
		const body = hold ? inHalves(file, hold) : new Response(file).body;
		return new Response(name ? counted(visited[visit], name, body, origin) : body, {
			status: found.status,
			headers
		});
	};

	return {
		answer: (path: string, body?: string, headers?: Record<string, string>) => {
			const visit = visits.find((name) => path.startsWith(`${visited[name].base}/`));
			return visit
				? visitAnswer(visit, path.slice(visited[visit].base.length), headers?.Origin || 'none')
				: answer(path, body, headers);
		},
		seen: { during: visited.during.seen, after: visited.after.seen, held: visited.held.seen },
		faults: async (visit: Visit, seconds = 60) => {
			const { seen } = visited[visit];
			await until(
				'every file is asked for and sent',
				() =>
					Promise.resolve(
						names.every((name) => seen.files[name]?.some(({ ended }) => ended !== undefined))
					),
				seconds
			).catch(console.error);
			await wait(pause);
			return faultsOf(visit, seen);
		}
	};
};

export const send = async (found: Response, response: ServerResponse) => {
	response.writeHead(found.status, Object.fromEntries(found.headers));
	await pipeline(found.body ?? [], response).catch(() => response.destroy());
};
