import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { hashOf } from './board-day.ts';
import { boardTables, secretOf, start } from './board-play.ts';
import { isStarter, remove } from './board-store.ts';

const gone = { boards: false, refused: 'gone' };

const playerOf = (person: number) => hashOf(secretOf(person));

beforeEach(() => {
	vi.useFakeTimers({ now: start, toFake: ['Date'] });
});

afterEach(() => {
	vi.useRealTimers();
});

test('erasing takes a player out of every board, with every nickname and the score, and touches nobody else', async () => {
	const { ask, rows, all } = boardTables();
	const { board: shared } = await ask(1, 'start', { nickname: 'Dana' });
	const { board: joined } = await ask(2, 'start');
	const { board: alone } = await ask(1, 'start', { nickname: 'Dana B' });
	await ask(2, 'join', { board: shared });
	await ask(1, 'join', { board: joined, nickname: 'Dana C' });
	const other = await playerOf(2);
	const own = await playerOf(1);
	const others = all(`SELECT * FROM players WHERE id = '${other}'`);
	expect(await ask(1, 'erase')).toEqual({ boards: true, left: 0 });
	const { players, boards, members } = rows();
	expect(players).toEqual(others);
	expect(boards).toHaveLength(2);
	expect(boards).toEqual(
		expect.arrayContaining([
			{ id: shared, members: 1, starter: null, removed: '' },
			{ id: joined, members: 1, starter: other, removed: '' }
		])
	);
	expect(members).toHaveLength(2);
	expect(JSON.stringify(rows())).not.toContain(own);
	expect(JSON.stringify(rows())).not.toContain('Dana');
	expect(await ask(9, 'look', { board: alone })).toEqual(gone);
	expect(await ask(1, 'list')).toEqual({ boards: true, list: [] });
	expect(await ask(1, 'score')).toEqual(gone);
});

test('erasing twice, or with a secret the server never saw, says done and writes nothing', async () => {
	const { ask, rows } = boardTables();
	await ask(1, 'start');
	await ask(2, 'start');
	await ask(1, 'erase');
	const before = rows();
	expect(await ask(1, 'erase')).toEqual({ boards: true, left: 0 });
	expect(await ask(9, 'erase')).toEqual({ boards: true, left: 0 });
	expect(await ask(9, 'erase', { secret: 'short' })).toEqual({ boards: false });
	expect(rows()).toEqual(before);
});

test('while removal is switched off, asking for it is refused and the starter is not named', async () => {
	const { ask, rows } = boardTables();
	const { board } = await ask(1, 'start');
	await ask(2, 'join', { board, nickname: 'Yossi' });
	const before = rows();
	expect(await ask(1, 'remove', { board, nickname: 'Yossi' })).toEqual({ boards: false });
	expect(rows()).toEqual(before);
	expect(await ask(1, 'open', { board })).not.toHaveProperty('starter');
});

test('only the starter can remove a member, who loses the score with the last board and cannot join again', async () => {
	const { ask, rows, database, all } = boardTables();
	const moment = { database, now: start };
	const { board } = await ask(1, 'start', { nickname: 'Dana' });
	await ask(2, 'join', { board, nickname: 'Yossi' });
	await ask(3, 'join', { board, nickname: 'Maya' });
	const { board: other } = await ask(3, 'start');
	const [starter, yossi, maya] = await Promise.all([1, 2, 3].map((person) => playerOf(person)));
	const before = rows();
	expect(await remove(moment, `${yossi}`, board, 'maya')).toBe(false);
	expect(await remove(moment, `${starter}`, board, 'dana')).toBe(false);
	expect(await remove(moment, `${starter}`, board, 'nobody')).toBe(false);
	expect(await remove(moment, `${starter}`, other, 'maya')).toBe(false);
	expect(rows()).toEqual(before);
	expect(await isStarter(moment, `${starter}`, board)).toBe(true);
	expect(await isStarter(moment, `${yossi}`, board)).toBe(false);
	expect(await remove(moment, `${starter}`, board, 'yossi')).toBe(true);
	expect(await remove(moment, `${starter}`, board, 'maya')).toBe(true);
	expect(all(`SELECT members, removed FROM boards WHERE id = '${board}'`)).toEqual([
		{ members: 1, removed: `${yossi}${maya}` }
	]);
	expect(all(`SELECT id FROM players WHERE id IN ('${yossi}', '${maya}')`)).toEqual([{ id: maya }]);
	expect(await ask(2, 'open', { board })).toEqual(gone);
	expect(await ask(2, 'join', { board, nickname: 'Yossi' })).toEqual(gone);
	expect(await ask(3, 'join', { board, nickname: 'Maya' })).toEqual(gone);
	expect(await ask(4, 'join', { board, nickname: 'Yossi' })).toEqual({ boards: true, board });
});
