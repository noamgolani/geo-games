import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { hashOf } from './board-day.ts';
import { boardTables, secretOf, start } from './board-play.ts';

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
			{ id: shared, members: 1, starter: null },
			{ id: joined, members: 1, starter: other }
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
