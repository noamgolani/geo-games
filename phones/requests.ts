import type { ServerResponse } from 'node:http';
import { pipeline } from 'node:stream/promises';
import { setTimeout as wait } from 'node:timers/promises';
import type { BoardsSite } from './boards-site.ts';
import { until } from './phone.ts';

export const visits = ['during', 'after'] as const;

export type Visit = (typeof visits)[number];

const names = [
	'areas',
	'landmarks',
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

const main = { folder: '', script: '' };

const visitOf = (visit: Visit, { folder, script }: typeof main) => {
	const base = `${folder}/${visit}`;
	return {
		base,
		script: tellWhenTheGameAsks(base) + script,
		now: () => Date.now(),
		seen: {
			gameAsksForStreets: [] as number[],
			files: Object.fromEntries(names.map((name) => [name, [] as Sent[]]))
		},
		streetsEnded: Promise.withResolvers<void>(),
		gameAsked: Promise.withResolvers<void>()
	};
};

type Seen = ReturnType<typeof visitOf>['seen'];

export const faultsOf = (visit: Visit, { gameAsksForStreets, files }: Seen) => {
	const [asks] = gameAsksForStreets;
	const ended = files.streets?.[0]?.ended;
	const inOrder =
		asks !== undefined && ended !== undefined && (visit === 'during' ? asks < ended : asks > ended);
	return [
		...(inOrder
			? []
			: [`${visit}: the game did not ask ${visit} the early download of the streets`]),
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

const signals = ({ now, seen, script, gameAsked }: Visited, path: string) => {
	if (path === '/game-asks.js')
		return new Response(script, {
			headers: { 'Content-Type': 'text/javascript' }
		});
	if (path !== '/game-asks') return null;
	seen.gameAsksForStreets.push(now());
	gameAsked.resolve();
	return new Response(null, { status: 204 });
};

export const countRequests = (answer: BoardsSite['answer'], pause = 1000, proof = main) => {
	const visited = { during: visitOf('during', proof), after: visitOf('after', proof) };

	const visitAnswer = async (visit: Visit, path: string, origin: string) => {
		const { base, streetsEnded, gameAsked } = visited[visit];
		const signal = signals(visited[visit], path);
		if (signal) return signal;
		if (visit === 'after' && path.includes('/nodes/2.'))
			await streetsEnded.promise.then(() => wait(pause));
		const found = await answer(path);
		if (path === '/') return pageOf(base, found);
		if (!path.startsWith('/_app/immutable/')) return found;
		const headers = { ...Object.fromEntries(found.headers), ...liveHeaders };
		const name = nameOf(path);
		const held = name === 'streets' && visit === 'during';
		const body = held
			? inHalves(
					await found.bytes(),
					gameAsked.promise.then(() => wait(pause))
				)
			: found.body;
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
		seen: { during: visited.during.seen, after: visited.after.seen },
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
