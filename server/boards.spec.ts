import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { boardTables, post, secretOf, start } from './board-play.ts';
import { onRequest } from './functions/api/boards.ts';
import type { Database } from './functions/api/misses.ts';

const none = { boards: false };
const gone = { boards: false, refused: 'gone' };
const nowhere = 'A'.repeat(22);

beforeEach(() => {
	vi.useFakeTimers({ now: start, toFake: ['Date'] });
});

afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
});

test('start, look, join, list, open, score and leave, from the first member to the last', async () => {
	const { ask, rows } = boardTables();
	const { board, ...started } = await ask(1, 'start', { nickname: 'Dana', score: [1, 2, 3, 4] });
	expect(started).toEqual({ boards: true });
	expect(board).toMatch(/^[\w-]{22}$/u);
	expect(await ask(2, 'look', { board })).toEqual({ boards: true, members: 1 });
	expect(await ask(2, 'join', { board, nickname: ' נועה   לוי ' })).toEqual({
		boards: true,
		board
	});
	const { list } = await ask(1, 'list');
	expect(list).toEqual([{ board, members: 2, names: expect.any(Array) }]);
	expect(list[0].names.toSorted()).toEqual(['Dana', 'נועה לוי']);
	expect(await ask(1, 'open', { board })).toEqual({
		boards: true,
		members: [
			{ nickname: 'נועה לוי', own: false, day: '2027-01-10', score: [10, 1000, 5, 500] },
			{ nickname: 'Dana', own: true, day: '2027-01-10', score: [1, 2, 3, 4] }
		]
	});
	vi.setSystemTime(start + 100_000);
	expect(await ask(1, 'score', { score: [2, 3, 4, 5] })).toEqual({ boards: true, saved: true });
	expect((await ask(2, 'open', { board })).members[1].score).toEqual([2, 3, 4, 5]);
	expect(await ask(1, 'leave', { board })).toEqual({ boards: true, left: 0 });
	expect(await ask(2, 'look', { board })).toEqual({ boards: true, members: 1 });
	expect(await ask(2, 'leave', { board })).toEqual({ boards: true, left: 0 });
	expect(await ask(2, 'look', { board })).toEqual(gone);
	expect(rows()).toMatchObject({ players: [], boards: [], members: [] });
});

test('only a same-origin POST to rehov.app with a database is answered, always in JSON', async () => {
	const { sqlite, database, ask } = boardTables();
	const { board } = await ask(1, 'start');
	const bound = { BOARDS: database };
	const answer = async (request: Request, env: { BOARDS?: Database } = bound) => {
		const response = await onRequest({ request, env });
		expect(response.headers.get('Content-Type')).toContain('application/json');
		expect(response.headers.get('Cache-Control')).toBe('no-store');
		expect(response.headers.get('X-Content-Type-Options')).toBe('nosniff');
		return [response.status, await response.json()];
	};
	const look = JSON.stringify({ action: 'look', board });
	const at = (url: string) => new Request(url, post(look));
	expect(await answer(post(look))).toEqual([200, { boards: true, members: 1 }]);
	const refused = [
		at('https://geo-games.pages.dev/api/boards'),
		at('https://preview.geo-games.pages.dev/api/boards'),
		at('https://0a1b2c3d.geo-games.pages.dev/api/boards'),
		at('https://www.rehov.app/api/boards'),
		at('https://rehov.app.example.com/api/boards'),
		at('https://rehov.app:8443/api/boards'),
		post(look, { Origin: 'https://example.com' }),
		post(look, { Origin: 'https://geo-games.pages.dev' }),
		post(look, { Origin: 'null' }),
		post(look, { Origin: '' }),
		post(look, { 'Sec-Fetch-Site': 'cross-site' }),
		post(look, { 'Sec-Fetch-Site': 'same-site' }),
		post(look, { 'Sec-Fetch-Site': 'none' }),
		new Request(post(look), { method: 'PUT' }),
		new Request('https://rehov.app/api/boards', { headers: { Origin: 'https://rehov.app' } }),
		post(look.padEnd(1025))
	];
	const answers = await Promise.all(refused.map((request) => answer(request)));
	answers.push(await answer(post(look), {}));
	expect(await answer(post(look.padEnd(1024)))).toEqual([200, { boards: true, members: 1 }]);
	sqlite.exec('DROP TABLE members');
	answers.push(await answer(post(look)));
	expect(answers).toEqual(answers.map(() => [403, none]));
	expect(answers).toHaveLength(18);
});

test('a body that is broken, or a value of the wrong kind, writes nothing', async () => {
	const { rows, reply, ask } = boardTables();
	const bodies = ['', '{', 'null', '3', '"start"', '[]', '{}', '{"action":"start"}'];
	const answers = await Promise.all(bodies.map((body) => reply(post(body))));
	expect(answers).toEqual(bodies.map(() => none));
	expect(await ask(1, 'remove')).toEqual(none);
	const scores = [
		[1, 2, 3],
		[1, 2, 3, 4, 5],
		[-1, 2, 3, 4],
		[1.5, 2, 3, 4],
		[1, 2, 3, Number.NaN],
		[1, 2, 3, 1e300]
	];
	const sent = scores.map((score) => ask(1, 'start', { score }));
	sent.push(ask(1, 'start', { score: '1234' }));
	expect(await Promise.all(sent)).toEqual(sent.map(() => none));
	expect(await ask(1, 'start', { nickname: '12345' })).toEqual({
		boards: false,
		refused: 'nickname'
	});
	expect(Object.values(rows()).flat()).toEqual([]);
});

test('only a secret of exactly 256 bits in the link alphabet is accepted, and only its hash is kept', async () => {
	const { ask, rows } = boardTables();
	const secret = secretOf(1);
	const wrong = [
		'',
		secret.slice(1),
		`${secret}A`,
		`${secret}=`,
		`${secret.slice(0, 42)}B`,
		`${secret.slice(0, 42)}/`,
		`+${secret.slice(1)}`,
		` ${secret.slice(1)}`,
		`א${secret.slice(1)}`
	];
	const answers = await Promise.all(wrong.map((text) => ask(1, 'start', { secret: text })));
	expect(answers).toEqual(wrong.map(() => none));
	expect(Object.values(rows()).flat()).toEqual([]);
	const { board } = await ask(1, 'start');
	const { players, boards } = rows();
	expect(players).toEqual([
		expect.objectContaining({ id: expect.stringMatching(/^[\da-f]{64}$/u) })
	]);
	expect(boards).toEqual([{ id: board, members: 1, starter: players?.[0]?.id }]);
	expect(JSON.stringify(rows())).not.toContain(secret);
});

test('a missing board, an expired one and one of other players get the same answer', async () => {
	const { ask, all } = boardTables();
	const old = await ask(3, 'start');
	vi.setSystemTime(new Date('2027-07-11T12:00:00Z'));
	const { board } = await ask(1, 'start');
	await ask(2, 'start');
	const asked = [nowhere, old.board, board, 'short', ''].flatMap((id) => [
		ask(2, 'open', { board: id }),
		ask(2, 'leave', { board: id }),
		ask(9, 'open', { board: id }),
		ask(9, 'leave', { board: id })
	]);
	asked.push(
		...[nowhere, old.board, 'short'].flatMap((id) => [
			ask(2, 'look', { board: id }),
			ask(2, 'join', { board: id })
		]),
		ask(9, 'score')
	);
	expect(await Promise.all(asked)).toEqual(asked.map(() => gone));
	expect(all('SELECT * FROM members')).toHaveLength(2);
});

test('no answer holds the hash of a player, a secret or an address, and nothing is logged', async () => {
	const logs = (['log', 'info', 'warn', 'error', 'debug'] as const).map((level) =>
		vi.spyOn(console, level).mockImplementation(() => {})
	);
	const { ask, sqlite, all } = boardTables();
	const { board } = await ask(1, 'start');
	await ask(2, 'join', { board });
	const answers = JSON.stringify([
		await ask(2, 'look', { board }),
		await ask(2, 'list'),
		await ask(2, 'open', { board }),
		await ask(2, 'score')
	]);
	const kept = all('SELECT id FROM players UNION SELECT id FROM addresses').map(
		({ id }) => `${id}`
	);
	const hidden = [...kept, secretOf(1), secretOf(2), '192.0.2.'];
	expect(hidden).toHaveLength(7);
	expect(hidden.filter((text) => answers.includes(text))).toEqual([]);
	sqlite.exec('DROP TABLE players');
	expect(await ask(1, 'open', { board })).toEqual(none);
	expect(logs.flatMap((log) => log.mock.calls)).toEqual([]);
});
