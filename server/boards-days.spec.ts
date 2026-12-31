import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { boardTables, start } from './board-play.ts';

const day = 86_400_000;
const gone = { boards: false, refused: 'gone' };

beforeEach(() => {
	vi.useFakeTimers({ now: start, toFake: ['Date'] });
});

afterEach(() => {
	vi.useRealTimers();
});

test('a secret that is in no board writes nothing, also as the first request of a day', async () => {
	const { ask, rows } = boardTables();
	const { board } = await ask(1, 'start');
	const strange = async () => {
		const before = rows();
		expect(await ask(2, 'list')).toEqual({ boards: true, list: [] });
		expect(await ask(2, 'score')).toEqual(gone);
		expect(await ask(2, 'open', { board })).toEqual(gone);
		expect(await ask(2, 'leave', { board })).toEqual(gone);
		expect(await ask(2, 'look', { board })).toEqual({ boards: true, members: 1 });
		expect(rows()).toEqual(before);
	};
	await strange();
	vi.setSystemTime(start + day);
	await strange();
});

test('address codes and the random value are gone after the next day begins, whoever begins it', async () => {
	const { ask, rows } = boardTables();
	const home = '198.51.100.7';
	const { board } = await ask(1, 'start', {}, home);
	const first = rows();
	expect(JSON.stringify(first)).not.toContain(home);
	vi.setSystemTime(start + day);
	expect(await ask(9, 'look', { board })).toEqual({ boards: true, members: 1 });
	expect(rows()).toEqual(first);
	await ask(1, 'list');
	expect(rows().addresses).toEqual([]);
	expect(rows().budget).toEqual([expect.objectContaining({ day: '2027-01-11', used: 0 })]);
	expect(rows().budget?.[0]?.salt).not.toBe(first.budget?.[0]?.salt);
	await ask(2, 'start', {}, home);
	expect(rows().addresses?.[0]?.id).not.toBe(first.addresses?.[0]?.id);
	vi.setSystemTime(start + 2 * day);
	const second = rows();
	await ask(3, 'join', { board }, '203.0.113.5');
	expect(rows().addresses).toHaveLength(1);
	expect(rows().addresses).not.toEqual(second.addresses);
	expect(rows().budget).toEqual([expect.objectContaining({ day: '2027-01-12', used: 1 })]);
});

test('after 6 months without a visit players and their boards are gone, first in the answers, then in the tables', async () => {
	const { ask, rows, all } = boardTables();
	const { board } = await ask(1, 'start');
	const lonely = await ask(2, 'start');
	await ask(2, 'join', { board });
	await ask(3, 'join', { board });
	vi.setSystemTime(new Date('2027-07-10T12:00:00Z'));
	expect(await ask(9, 'look', { board })).toEqual({ boards: true, members: 3 });
	await ask(3, 'open', { board });
	vi.setSystemTime(new Date('2027-07-11T12:00:00Z'));
	const before = rows();
	expect(await ask(9, 'look', { board })).toEqual({ boards: true, members: 1 });
	expect(await ask(9, 'look', { board: lonely.board })).toEqual(gone);
	expect(await ask(1, 'open', { board })).toEqual(gone);
	expect(await ask(1, 'score')).toEqual(gone);
	expect(rows()).toEqual(before);
	expect((await ask(3, 'list')).list).toEqual([{ board, members: 1, names: [] }]);
	expect(all('SELECT id, members, starter FROM boards')).toEqual([
		{ id: board, members: 1, starter: null }
	]);
	expect(rows().players).toHaveLength(1);
	expect(rows().members).toHaveLength(1);
});

test('a score within 100 seconds of the last written one is skipped, and the answer says so', async () => {
	const { ask, all } = boardTables();
	const scored = () => all('SELECT scored, streets FROM players');
	await ask(1, 'start');
	vi.setSystemTime(start + 99_999);
	expect(await ask(1, 'score', { score: [11, 1100, 5, 500] })).toEqual({
		boards: true,
		saved: false
	});
	expect(scored()).toEqual([{ scored: start, streets: 10 }]);
	vi.setSystemTime(start + 100_000);
	const both = await Promise.all([
		ask(1, 'score', { score: [12, 1200, 5, 500] }),
		ask(1, 'score', { score: [13, 1300, 5, 500] })
	]);
	expect(both).toContainEqual({ boards: true, saved: true });
	expect(both).toContainEqual({ boards: true, saved: false });
	expect(scored()).toEqual([{ scored: start + 100_000, streets: expect.any(Number) }]);
	expect(scored()[0]?.streets).toBeGreaterThan(11);
});

test('an unchanged score writes only the day last seen, once a day, and keeps the day shown', async () => {
	const { ask, rows, all } = boardTables();
	const { board } = await ask(1, 'start');
	vi.setSystemTime(start + day);
	const changes = () => all('SELECT total_changes() AS total')[0]?.total;
	await ask(1, 'list');
	const listed = Number(changes());
	expect(await ask(1, 'score')).toEqual({ boards: true, saved: true });
	expect(changes()).toBe(listed + 1);
	await ask(1, 'score');
	await ask(1, 'open', { board });
	expect(changes()).toBe(listed + 1);
	expect(rows().players).toEqual([
		expect.objectContaining({ seen: '2027-01-11', scored: start, streets: 10 })
	]);
	expect((await ask(1, 'open', { board })).members[0].day).toBe('2027-01-10');
});

test('a score is lowered to the size of the city when it is written and again when it is read', async () => {
	const { ask, all, sqlite } = boardTables();
	const most = [2445, 732_229, 2445, 732_229];
	const { board } = await ask(1, 'start', { score: [2446, 732_230, 9_999_999, 9_999_999] });
	expect(all('SELECT streets, metres, hard_streets, hard_metres FROM players')).toEqual([
		{ streets: 2445, metres: 732_229, hard_streets: 2445, hard_metres: 732_229 }
	]);
	sqlite.exec(
		'UPDATE players SET streets = 3000, metres = 800000, hard_streets = 3000, hard_metres = 800000'
	);
	expect((await ask(1, 'open', { board })).members[0].score).toEqual(most);
});

test('a join that the next day overtakes is refused and writes nothing', async () => {
	const { ask, rows, sqlite, database } = boardTables();
	const { board } = await ask(1, 'start');
	sqlite.exec('DELETE FROM budget');
	vi.spyOn(database, 'batch').mockResolvedValueOnce([{ results: [{ salt: 'of yesterday' }] }]);
	const before = rows();
	expect(await ask(2, 'join', { board })).toEqual({ boards: false, refused: 'again' });
	expect(rows()).toEqual(before);
});

test('leaving says how many boards are left, and the player goes with the last one', async () => {
	const { ask, rows, all } = boardTables();
	const { board } = await ask(1, 'start');
	const second = await ask(1, 'start');
	await ask(2, 'join', { board });
	expect(await ask(1, 'leave', { board })).toEqual({ boards: true, left: 1 });
	expect(all(`SELECT members, starter FROM boards WHERE id = '${board}'`)).toEqual([
		{ members: 1, starter: null }
	]);
	expect(await ask(1, 'leave', { board })).toEqual(gone);
	expect(await ask(1, 'leave', { board: second.board })).toEqual({ boards: true, left: 0 });
	expect(rows().players).toHaveLength(1);
	expect(rows().boards).toHaveLength(1);
});

const find = (
	typed: string
) => `SELECT members.board, members.plain, members.nickname, boards.members AS people
FROM members JOIN boards ON boards.id = members.board
WHERE members.plain LIKE '%${typed}%' ORDER BY members.plain, members.board;`;

const deletion = (
	board: string,
	plain: string
) => `DELETE FROM members WHERE board = '${board}' AND plain = '${plain}';
UPDATE boards SET members = (SELECT COUNT(*) FROM members WHERE board = boards.id),
  starter = (SELECT player FROM members WHERE board = boards.id AND player = boards.starter)
WHERE members <> (SELECT COUNT(*) FROM members WHERE board = boards.id);
DELETE FROM boards WHERE members = 0;
DELETE FROM players WHERE id NOT IN (SELECT player FROM members);`;

test('the SQL the owner runs by hand deletes one row, also when the nickname is written like SQL', async () => {
	const { ask, sqlite, rows, all } = boardTables();
	const hostile = "a' OR '1";
	const { board } = await ask(1, 'start', { nickname: hostile });
	await ask(2, 'join', { board, nickname: 'Dana' });
	const { board: alone } = await ask(1, 'start', { nickname: hostile });
	await ask(3, 'start', { nickname: 'שירה' });
	const found = all(find('aor'));
	expect(found).toHaveLength(2);
	expect(found).toContainEqual({ board, plain: 'aor1', nickname: hostile, people: 2 });
	expect(all(find('שיר'))).toHaveLength(1);
	const before = rows();
	sqlite.exec(deletion(board, 'aor1'));
	expect(await ask(1, 'open', { board })).toEqual(gone);
	expect(await ask(1, 'open', { board: alone })).toHaveProperty('members.length', 1);
	expect(all(`SELECT members, starter FROM boards WHERE id = '${board}'`)).toEqual([
		{ members: 1, starter: null }
	]);
	expect(rows().members).toHaveLength(3);
	expect(rows().players).toEqual(before.players);
	sqlite.exec(deletion(alone, 'aor1'));
	expect(await ask(9, 'look', { board: alone })).toEqual(gone);
	expect(rows().boards).toHaveLength(2);
	expect(rows().players).toHaveLength(2);
	expect(all(find('aor'))).toEqual([]);
});

test('the SQL the owner runs when boards are switched off empties every table', async () => {
	const { ask, sqlite, rows } = boardTables();
	await ask(1, 'start');
	sqlite.exec(
		'DELETE FROM members; DELETE FROM boards; DELETE FROM players; DELETE FROM addresses; DELETE FROM budget;'
	);
	expect(Object.values(rows()).flat()).toEqual([]);
});
