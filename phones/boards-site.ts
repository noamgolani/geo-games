import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { boardTables, post } from '../server/board-play.ts';
import { onRequest } from '../server/functions/api/boards.ts';

export const home = 'https://rehov.app';

const types = new Map([
	['.css', 'text/css'],
	['.html', 'text/html'],
	['.js', 'text/javascript'],
	['.json', 'application/json'],
	['.mjs', 'text/javascript'],
	['.png', 'image/png'],
	['.svg', 'image/svg+xml'],
	['.woff2', 'font/woff2']
]);

export const fileAt = async (path: string, folder = 'build-boards') => {
	try {
		return new Response(await readFile(join(folder, path === '/' ? 'index.html' : path)), {
			headers: { 'Content-Type': types.get(extname(path) || '.html') ?? 'application/octet-stream' }
		});
	} catch {
		return new Response(null, { status: 404 });
	}
};

const longNames = new Map([
	[2, 'Alexandra'],
	[26, 'Alexandra Rothschild'],
	[44, 'סבתא של איתי מהמושבה'],
	[48, 'אלכסנדרה הגדולה מיפו'],
	[49, 'Alexandra Montefiore']
]);

type Instead = { says?: ((action: string) => object | undefined) | undefined };

export const boardsSite = () => {
	const { sqlite, database, ask } = boardTables();
	const asked: string[] = [];
	const pause = { milliseconds: 0 };
	const instead: Instead = {};
	return {
		asked,
		pause,
		instead,
		answer: async (path: string, body = '', headers: Record<string, string> = {}) => {
			const { pathname } = new URL(path, home);
			asked.push(pathname);
			if (pathname !== '/api/boards') return fileAt(pathname);
			await wait(pause.milliseconds);
			const { action, score } = JSON.parse(body);
			const madeUp = instead.says?.(action);
			const answer = madeUp
				? Response.json(madeUp)
				: await onRequest({ request: post(body, headers), env: { BOARDS: database } });
			const said = (await answer.clone().text()).slice(0, 60);
			console.log(new Date().toISOString(), 'server', answer.status, action, score, said);
			return answer;
		},
		boardOf49: async () => {
			const { board } = await ask(1, 'start', { nickname: 'dana' });
			for (let person = 2; person < 50; person += 1) {
				const nickname = longNames.get(person);
				await ask(person, 'join', {
					board,
					score: [2000 - person, 9000 * (50 - person), 0, 0],
					...(nickname && { nickname })
				});
			}
			return `#board=1${board}`;
		},
		streetsOf: (nickname: string) =>
			sqlite
				.prepare('SELECT streets FROM players JOIN members ON player = id WHERE nickname = ?')
				.all(nickname)
				.map(({ streets }) => Number(streets)),
		scoresAreOld: () => sqlite.exec('UPDATE players SET scored = 0')
	};
};

export type BoardsSite = ReturnType<typeof boardsSite>;
