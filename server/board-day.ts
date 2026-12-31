import type { Database, Statement } from './functions/api/misses.ts';

export type Moment = { database: Database; now: number };

type Values = Record<string, string | number>;

export const active = "seen >= date(:today, '-6 months')";

const expired = `SELECT id FROM players WHERE NOT ${active}`;

const cleanUp = [
	`UPDATE boards SET
		members = (SELECT COUNT(*) FROM members WHERE board = boards.id AND player NOT IN (${expired})),
		starter = CASE WHEN starter IN (${expired}) THEN NULL ELSE starter END
	WHERE id IN (SELECT board FROM members WHERE player IN (${expired}))`,
	`DELETE FROM members WHERE player IN (${expired})`,
	`DELETE FROM players WHERE NOT ${active}`,
	'DELETE FROM boards WHERE members = 0',
	'DELETE FROM addresses WHERE NOT EXISTS (SELECT 1 FROM budget WHERE day >= :today)',
	'DELETE FROM budget WHERE day < :today',
	"INSERT INTO budget VALUES (:today, :salt, 0, '') ON CONFLICT DO NOTHING",
	'SELECT salt FROM budget WHERE day = :today'
];

export const dayOf = (time: number): string => new Date(time).toISOString().slice(0, 10);

export const randomText = (bytes: number): string =>
	btoa(String.fromCodePoint(...crypto.getRandomValues(new Uint8Array(bytes))))
		.replaceAll('+', '-')
		.replaceAll('/', '_')
		.replaceAll('=', '');

export const hashOf = async (text: string): Promise<string> =>
	[...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))]
		.map((byte) => byte.toString(16).padStart(2, '0'))
		.join('');

export const statements = (
	{ database, now }: Moment,
	values: Values,
	texts: string[]
): Statement[] => {
	const known = new Map(Object.entries({ today: dayOf(now), now, ...values }));
	return texts.map((text) => {
		const bound: (string | number)[] = [];
		const sql = text.replaceAll(/:(\w+)/gu, (_, name: string) => {
			const value = known.get(name);
			if (value === undefined) throw new Error(`No value for ${name}`);
			bound.push(value);
			return '?';
		});
		return database.prepare(sql).bind(...bound);
	});
};

const startDay = async (moment: Moment): Promise<string> => {
	const done = await moment.database.batch<{ salt: string }>(
		statements(moment, { salt: randomText(32) }, cleanUp)
	);
	return done.at(-1)?.results[0]?.salt ?? '';
};

export const saltToday = async (moment: Moment): Promise<string> => {
	const [found] = await moment.database.batch<{ salt: string }>(
		statements(moment, {}, ['SELECT salt FROM budget WHERE day = :today'])
	);
	return found?.results[0]?.salt ?? startDay(moment);
};

export const isMember = async (moment: Moment, player: string): Promise<boolean> => {
	const [found] = await moment.database.batch<{ begun: number }>(
		statements(moment, { player }, [
			`SELECT EXISTS (SELECT 1 FROM budget WHERE day = :today) AS begun FROM players
			WHERE id = :player AND ${active} AND EXISTS (SELECT 1 FROM members WHERE player = :player)`
		])
	);
	const begun = found?.results[0]?.begun;
	if (begun === 0) await startDay(moment);
	return begun !== undefined;
};
