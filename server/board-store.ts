import { cityTotals, randomText } from '../src/lib/boards-rules.ts';
import {
	active,
	dayOf,
	hashOf,
	isMember,
	type Moment,
	saltToday,
	statements
} from './board-day.ts';

export type Score = [streets: number, metres: number, hardStreets: number, hardMetres: number];

const mostMembers = 50;

const mostBoards = 10;

const mostPerDay = 2000;

const mostPerNetwork = 50;

const scorePause = 100_000;

const won = 'EXISTS (SELECT 1 FROM budget WHERE day = :today AND last = :turn)';

const here = 'EXISTS (SELECT 1 FROM members WHERE board = :board AND player = :player)';

const limits = `
	WHEN (SELECT COUNT(*) FROM members WHERE player = :player) >= ${mostBoards} THEN 'boards'
	WHEN (SELECT used FROM budget WHERE day = :today) >= ${mostPerDay} THEN 'day'
	WHEN (SELECT used FROM addresses WHERE id = :address) >= ${mostPerNetwork} THEN 'network'
	WHEN NOT EXISTS (SELECT 1 FROM budget WHERE day = :today) THEN 'again'`;

const startVerdict = `CASE ${limits} ELSE 'in' END`;

const joinVerdict = `CASE
	WHEN NOT EXISTS (SELECT 1 FROM boards WHERE id = :board) THEN 'gone'
	WHEN (SELECT instr(removed, :player) FROM boards WHERE id = :board) > 0 THEN 'gone'
	WHEN ${here} THEN 'member'
	WHEN (SELECT members FROM boards WHERE id = :board) >= ${mostMembers} THEN 'full'
	WHEN EXISTS (SELECT 1 FROM members WHERE board = :board AND plain = :plain) THEN 'taken'
	${limits} ELSE 'in' END`;

const newBoard = `INSERT INTO boards (id, members, starter) SELECT :board, 1, :player WHERE ${won}`;

const oneMore = `UPDATE boards SET members = members + 1 WHERE id = :board AND ${won}`;

const seenAndScore = (condition: string) => [
	`UPDATE players SET scored = :now, streets = :streets, metres = :metres,
		hard_streets = :hardStreets, hard_metres = :hardMetres
	WHERE id = :player AND scored <= :now - ${scorePause} AND ${condition}
		AND (streets, metres, hard_streets, hard_metres) <> (:streets, :metres, :hardStreets, :hardMetres)`,
	`UPDATE players SET seen = :today WHERE id = :player AND seen < :today AND ${condition}`
];

const lowered = ([streets, metres, hardStreets, hardMetres]: Score): Score => [
	Math.min(streets, cityTotals.streets),
	Math.min(metres, cityTotals.metres),
	Math.min(hardStreets, cityTotals.streets),
	Math.min(hardMetres, cityTotals.metres)
];

const named = (sent: Score) => {
	const [streets, metres, hardStreets, hardMetres] = lowered(sent);
	return { streets, metres, hardStreets, hardMetres };
};

const nicknameAt = (skipped: number) =>
	`(SELECT nickname FROM members WHERE board = boards.id AND player <> :player ORDER BY player LIMIT 1 OFFSET ${skipped})`;

export const enter = async (
	moment: Moment,
	player: string,
	network: string,
	names: { nickname: string; plain: string },
	score: Score,
	invited?: string
): Promise<{ board: string; verdict: string }> => {
	const address = await hashOf(`${await saltToday(moment)} ${network}`);
	const board = invited ?? randomText(16);
	const verdict = invited === undefined ? startVerdict : joinVerdict;
	const values = {
		player,
		address,
		board,
		turn: randomText(16),
		...names,
		...named(score)
	};
	const [decided] = await moment.database.batch<{ verdict: string }>(
		statements(moment, values, [
			`SELECT ${verdict} AS verdict`,
			`UPDATE budget SET used = used + 1, last = :turn WHERE day = :today AND ${verdict} = 'in'`,
			`INSERT INTO addresses SELECT :address, 1 WHERE ${won}
			ON CONFLICT (id) DO UPDATE SET used = used + 1`,
			invited === undefined ? newBoard : oneMore,
			`INSERT INTO members SELECT :board, :player, :nickname, :plain WHERE ${won}`,
			`INSERT INTO players
			SELECT :player, :today, :now, :streets, :metres, :hardStreets, :hardMetres WHERE ${won}
			ON CONFLICT (id) DO NOTHING`,
			...seenAndScore(won)
		])
	);
	return { board, verdict: decided?.results[0]?.verdict ?? 'again' };
};

export const invitation = async (moment: Moment, board: string): Promise<number> => {
	const [found] = await moment.database.batch<{ members: number }>(
		statements(moment, { board }, [
			`SELECT COUNT(*) AS members FROM members JOIN players ON players.id = player
			WHERE board = :board AND ${active}`
		])
	);
	return found?.results[0]?.members ?? 0;
};

export const list = async (moment: Moment, player: string) => {
	if (!(await isMember(moment, player))) return [];
	const [found] = await moment.database.batch<{
		board: string;
		members: number;
		one: string | null;
		two: string | null;
	}>(
		statements(moment, { player }, [
			`SELECT id AS board, members, ${nicknameAt(0)} AS one, ${nicknameAt(1)} AS two
			FROM boards WHERE id IN (SELECT board FROM members WHERE player = :player)`
		])
	);
	return (found?.results ?? []).map(({ board, members, one, two }) => ({
		board,
		members,
		names: [one, two].filter((name) => name !== null)
	}));
};

export const open = async (moment: Moment, player: string, board: string) => {
	if (!(await isMember(moment, player))) return [];
	const [, found] = await moment.database.batch<{
		nickname: string;
		own: number;
		scored: number;
		streets: number;
		metres: number;
		hardStreets: number;
		hardMetres: number;
	}>(
		statements(moment, { player, board }, [
			`UPDATE players SET seen = :today WHERE id = :player AND seen < :today AND ${here}`,
			`SELECT nickname, player = :player AS own, scored, streets, metres,
				hard_streets AS hardStreets, hard_metres AS hardMetres
			FROM members JOIN players ON players.id = player
			WHERE board = :board AND ${here} ORDER BY metres DESC, plain`
		])
	);
	return (found?.results ?? []).map((row) => {
		const score = lowered([row.streets, row.metres, row.hardStreets, row.hardMetres]);
		return { nickname: row.nickname, own: row.own === 1, day: dayOf(row.scored), score };
	});
};

export const send = async (
	moment: Moment,
	player: string,
	score: Score
): Promise<boolean | undefined> => {
	if (!(await isMember(moment, player))) return;
	const kept = await moment.database.batch<{ saved: number }>(
		statements(moment, { player, ...named(score) }, [
			...seenAndScore('EXISTS (SELECT 1 FROM members WHERE player = :player)'),
			`SELECT (streets, metres, hard_streets, hard_metres)
				= (:streets, :metres, :hardStreets, :hardMetres) AS saved
			FROM players WHERE id = :player`
		])
	);
	const saved = kept.at(-1)?.results[0]?.saved;
	return saved === undefined ? undefined : saved === 1;
};

export const leave = async (
	moment: Moment,
	player: string,
	board: string
): Promise<number | undefined> => {
	if (!(await isMember(moment, player))) return;
	const done = await moment.database.batch<{ found: number }>(
		statements(moment, { player, board }, [
			`SELECT ${here} AS found`,
			`UPDATE boards SET members = members - 1, starter = NULLIF(starter, :player)
			WHERE id = :board AND ${here}`,
			'DELETE FROM members WHERE board = :board AND player = :player',
			'DELETE FROM boards WHERE id = :board AND members = 0',
			`DELETE FROM players
			WHERE id = :player AND NOT EXISTS (SELECT 1 FROM members WHERE player = :player)`,
			'SELECT COUNT(*) AS found FROM members WHERE player = :player'
		])
	);
	const [was] = done;
	return was?.results[0]?.found === 1 ? done.at(-1)?.results[0]?.found : undefined;
};

export const erase = async (moment: Moment, player: string): Promise<number> => {
	const own = '(SELECT board FROM members WHERE player = :player)';
	await moment.database.batch(
		statements(moment, { player }, [
			`UPDATE boards SET members = members - 1, starter = NULLIF(starter, :player) WHERE id IN ${own}`,
			`DELETE FROM boards WHERE members = 0 AND id IN ${own}`,
			'DELETE FROM members WHERE player = :player',
			'DELETE FROM players WHERE id = :player'
		])
	);
	return 0;
};

const started = 'EXISTS (SELECT 1 FROM boards WHERE id = :board AND starter = :player)';

export const isStarter = async (
	moment: Moment,
	player: string,
	board: string
): Promise<boolean> => {
	const [found] = await moment.database.batch<{ yes: number }>(
		statements(moment, { player, board }, [`SELECT ${started} AS yes`])
	);
	return found?.results[0]?.yes === 1;
};

export const remove = async (
	moment: Moment,
	player: string,
	board: string,
	plain: string
): Promise<boolean> => {
	if (!(await isMember(moment, player))) return false;
	const other = `(SELECT player FROM members
		WHERE board = :board AND plain = :plain AND player <> :player AND ${started})`;
	const [found] = await moment.database.batch<{ yes: number }>(
		statements(moment, { player, board, plain }, [
			`SELECT ${other} IS NOT NULL AS yes`,
			`UPDATE boards SET members = members - 1, removed = removed || ${other}
			WHERE id = :board AND ${other} IS NOT NULL`,
			`DELETE FROM players WHERE id = ${other}
			AND (SELECT COUNT(*) FROM members WHERE player = players.id) = 1`,
			`DELETE FROM members WHERE board = :board AND player = ${other}`
		])
	);
	return found?.results[0]?.yes === 1;
};
