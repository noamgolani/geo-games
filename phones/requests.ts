import type { ServerResponse } from 'node:http';
import { pipeline } from 'node:stream/promises';
import { setTimeout as wait } from 'node:timers/promises';
import type { BoardsSite } from './boards-site.ts';
import { until } from './phone.ts';

export const visits = ['during', 'after'] as const;

const names = [
	'areas',
	'landmarks',
	'neighbourhoods',
	'places',
	'streets',
	'trees',
	'worker'
] as const;

const head = 3000;

const nameOf = (path: string) =>
	path.includes('/workers/') ? 'worker' : /\/assets\/(\w+)\..+\.json$/u.exec(path)?.[1];

const inHalves = (file: Uint8Array<ArrayBuffer>, mayEnd: Promise<void>) =>
	new ReadableStream({
		async start(controller) {
			controller.enqueue(file.subarray(0, file.length / 2));
			await mayEnd;
			controller.enqueue(file.subarray(file.length / 2));
			controller.close();
		}
	});

const visitOf = () => ({
	asked: [] as string[],
	streets: Promise.withResolvers<void>(),
	game: Promise.withResolvers<void>()
});

export const countRequests = (answer: BoardsSite['answer']) => {
	const visited = { during: visitOf(), after: visitOf() };

	const count = async (visit: (typeof visits)[number], path: string) => {
		const { asked, streets, game } = visited[visit];
		const name = nameOf(path);
		const isGame = path.includes('/nodes/2.');
		if (name) asked.push(name);
		if (name === 'streets') streets.resolve();
		if (isGame) game.resolve();
		if (isGame && visit === 'after') await streets.promise.then(() => wait(head));
		const found = await answer(path);
		if (path === '/') {
			const page = await found.text();
			return new Response(page.replaceAll('"/_app/', `"/${visit}/_app/`), found);
		}
		if (!path.startsWith('/_app/immutable/')) return found;
		const headers = new Headers(found.headers);
		headers.set('Cache-Control', 'public, max-age=31536000, immutable');
		headers.set('Access-Control-Allow-Origin', '*');
		const held = name === 'streets' && visit === 'during';
		const body = held
			? inHalves(
					await found.bytes(),
					game.promise.then(() => wait(head))
				)
			: found.body;
		return new Response(body, { status: found.status, headers });
	};

	return {
		answer: (path: string, body?: string, headers?: Record<string, string>) => {
			const visit = visits.find((name) => path.startsWith(`/${name}/`));
			return visit ? count(visit, path.slice(visit.length + 1)) : answer(path, body, headers);
		},
		faults: async (visit: (typeof visits)[number], seconds = 60) => {
			const { asked } = visited[visit];
			await until(
				'the page asks for every file',
				() => Promise.resolve(names.every((name) => asked.includes(name))),
				seconds
			).catch(console.error);
			await wait(1000);
			return names
				.map((name) => ({ name, times: asked.filter((other) => other === name).length }))
				.filter(({ times }) => times !== 1)
				.map(({ name, times }) => `${visit}: ${name} was asked for ${times} times, not once`);
		}
	};
};

export const send = async (found: Response, response: ServerResponse) => {
	response.writeHead(found.status, Object.fromEntries(found.headers));
	await pipeline(found.body ?? [], response).catch(() => response.destroy());
};
