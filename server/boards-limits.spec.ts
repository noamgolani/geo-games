import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { boardTables, post, secretOf, start } from './board-play.ts';

const refused = (reason: string) => ({ boards: false, refused: reason });
const people = (many: number, first = 100) => Array.from({ length: many }, (_, at) => first + at);

beforeEach(() => {
	vi.useFakeTimers({ now: start, toFake: ['Date'] });
});

afterEach(() => {
	vi.useRealTimers();
});

const counters = (rows: () => Record<string, object[]>) => {
	const { budget, addresses } = rows();
	return { budget, addresses };
};

test('a board holds 50 members, also when two join together, and a refusal counts nowhere', async () => {
	const { ask, rows, all } = boardTables();
	const { board } = await ask(1, 'start');
	await Promise.all(people(48).map((person) => ask(person, 'join', { board })));
	const both = await Promise.all([ask(2, 'join', { board }), ask(3, 'join', { board })]);
	expect(both).toContainEqual({ boards: true, board });
	expect(both).toContainEqual(refused('full'));
	expect(all('SELECT members FROM boards')).toEqual([{ members: 50 }]);
	const before = rows();
	expect(await ask(4, 'join', { board })).toEqual(refused('full'));
	expect(rows()).toEqual(before);
});

test('a player is in 10 boards at most, also when two starts arrive together', async () => {
	const { ask, rows } = boardTables();
	const { board } = await ask(2, 'start');
	await Promise.all(people(9).map(() => ask(1, 'start')));
	const both = await Promise.all([ask(1, 'start'), ask(1, 'join', { board })]);
	expect(both.filter(({ boards }) => boards)).toHaveLength(1);
	expect(both).toContainEqual(refused('boards'));
	const before = rows();
	expect(await ask(1, 'start')).toEqual(refused('boards'));
	expect(rows()).toEqual(before);
});

test('a curly apostrophe is stored as the straight one, and both are the same nickname', async () => {
	const { ask } = boardTables();
	const { board } = await ask(1, 'start', { nickname: 'O’Neil' });
	const { members } = await ask(1, 'open', { board });
	expect(members).toMatchObject([{ nickname: "O'Neil" }]);
	expect(await ask(2, 'join', { board, nickname: "O'Neil" })).toEqual(refused('taken'));
	const other = await ask(2, 'start', { nickname: "O'Neil" });
	expect(await ask(3, 'join', { board: other.board, nickname: 'O’Neil' })).toEqual(
		refused('taken')
	);
});

test('a nickname is taken whatever its case, spaces and punctuation, also when two join together', async () => {
	const { ask, rows } = boardTables();
	const { board } = await ask(1, 'start', { nickname: 'Dana Levi' });
	const same = await Promise.all(
		['dana levi', "DANA-LEVI'", 'danalevi', 'Ｄana levi'].map((nickname) =>
			ask(2, 'join', { board, nickname })
		)
	);
	expect(same).toEqual(same.map(() => refused('taken')));
	const both = await Promise.all([
		ask(2, 'join', { board, nickname: "ג'וני" }),
		ask(3, 'join', { board, nickname: 'ג׳וני' })
	]);
	expect(both).toContainEqual({ boards: true, board });
	expect(both).toContainEqual(refused('taken'));
	const before = rows();
	expect(await ask(4, 'join', { board, nickname: 'גוני' })).toEqual(refused('taken'));
	expect(await ask(4, 'join', { board: 'A'.repeat(22) })).toEqual(refused('gone'));
	expect(await ask(1, 'join', { board, nickname: 'other' })).toEqual(refused('member'));
	expect(rows()).toEqual(before);
	expect((await ask(4, 'start', { nickname: 'Dana Levi' })).boards).toBe(true);
});

test('2,000 starts and joins a day, also when two arrive together, and the next day starts again', async () => {
	const { ask, rows, sqlite } = boardTables();
	await ask(1, 'start');
	sqlite.exec('UPDATE budget SET used = 1999');
	const both = await Promise.all([ask(2, 'start'), ask(3, 'start')]);
	expect(both.filter(({ boards }) => boards)).toHaveLength(1);
	expect(both).toContainEqual(refused('day'));
	const before = rows();
	expect(await ask(4, 'start')).toEqual(refused('day'));
	expect(rows()).toEqual(before);
	vi.setSystemTime(start + 86_400_000);
	expect((await ask(4, 'start')).boards).toBe(true);
});

test('50 starts and joins a day from one address, also when two arrive together', async () => {
	const { ask, rows, all } = boardTables();
	const home = '198.51.100.7';
	await Promise.all(people(49).map((person) => ask(person, 'start', {}, home)));
	const both = await Promise.all([ask(1, 'start', {}, home), ask(2, 'start', {}, home)]);
	expect(both.filter(({ boards }) => boards)).toHaveLength(1);
	expect(both).toContainEqual(refused('network'));
	const before = counters(rows);
	expect(await ask(3, 'start', {}, home)).toEqual(refused('network'));
	expect(counters(rows)).toEqual(before);
	expect(all('SELECT used FROM addresses')).toEqual([{ used: 50 }]);
	expect((await ask(3, 'start', {}, '198.51.100.8')).boards).toBe(true);
	vi.setSystemTime(start + 86_400_000);
	expect((await ask(3, 'start', {}, home)).boards).toBe(true);
});

test('IPv6 counts by its first 48 bits, however it is written', async () => {
	const { ask, all } = boardTables();
	const same = [
		'2001:db8:7::1',
		'2001:0DB8:0007:ffff:1:2:3:4',
		'2001:db8:7:1::',
		'2001:db8:7::192.0.2.1'
	];
	await Promise.all(same.map((address, at) => ask(at, 'start', {}, address)));
	expect(all('SELECT used FROM addresses')).toEqual([{ used: 4 }]);
	await ask(5, 'start', {}, '2001:db8:8::1');
	expect(all('SELECT used FROM addresses ORDER BY used')).toEqual([{ used: 1 }, { used: 4 }]);
});

test('the address comes only from CF-Connecting-IP, and without a readable one nobody enters', async () => {
	const { ask, reply, rows, all } = boardTables();
	const { board } = await ask(1, 'start', {}, '192.0.2.1');
	const body = (person: number) =>
		JSON.stringify({
			action: 'join',
			secret: secretOf(person),
			board,
			nickname: 'Noa',
			score: [0, 0, 0, 0]
		});
	expect(
		await reply(post(body(2), { 'X-Forwarded-For': '198.51.100.9', 'X-Real-IP': '198.51.100.9' }))
	).toEqual({ boards: true, board });
	expect(all('SELECT used FROM addresses')).toEqual([{ used: 2 }]);
	const before = rows();
	const unreadable = [
		'',
		'unknown',
		'192.0.2',
		'192.0.2.1, 192.0.2.2',
		'1.2.3.256',
		'2001:db8',
		']'
	];
	const answers = await Promise.all(
		unreadable.map((address) =>
			reply(post(body(3), { 'CF-Connecting-IP': address, 'X-Forwarded-For': '198.51.100.9' }))
		)
	);
	const forwarded = post(body(3), { 'X-Forwarded-For': '198.51.100.9' });
	forwarded.headers.delete('CF-Connecting-IP');
	answers.push(await reply(forwarded));
	expect(answers).toEqual(answers.map(() => ({ boards: false })));
	expect(rows()).toEqual(before);
});

test('two first requests of a day that both find no random value share the one stored', async () => {
	const { ask, all, database } = boardTables();
	const { batch } = database;
	const reads = [1, 2].map(() => Promise.withResolvers<object[]>());
	const held = vi.spyOn(database, 'batch');
	for (const read of reads)
		held.mockImplementationOnce(async (statements) => {
			const found = await batch(statements);
			read.resolve(found);
			await Promise.all(reads.map(({ promise }) => promise));
			return found;
		});
	const home = '198.51.100.7';
	const both = await Promise.all([ask(1, 'start', {}, home), ask(2, 'start', {}, home)]);
	expect(await Promise.all(reads.map(({ promise }) => promise))).toEqual([
		[{ results: [] }],
		[{ results: [] }]
	]);
	expect(both.filter(({ boards }) => boards)).toHaveLength(2);
	expect(all('SELECT day, used, length(salt) AS size FROM budget')).toEqual([
		{ day: '2027-01-10', used: 2, size: 43 }
	]);
	expect(all('SELECT used FROM addresses')).toEqual([{ used: 2 }]);
});
