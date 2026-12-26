import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { type Database, onRequest, type Statement } from './functions/api/misses.ts';

const today = '2026-12-26';

const home = {
	Origin: 'https://rehov.app',
	'Sec-Fetch-Site': 'same-origin'
};

const line = (text: string, language = 'he', mode = 'normal') => [language, mode, text].join('\t');

const numbered = (many: number) =>
	Array.from({ length: many }, (_, index) => line(`street ${index}`)).join('\n');

const padded = (text: string, bytes: number) => line(text).padEnd(bytes, '\t');

const store = () => {
	const sqlite = new DatabaseSync(':memory:');
	sqlite.exec(readFileSync('server/create-tables.sql', 'utf8'));
	const prepare = (sql: string, values: SQLInputValue[] = []): Statement => ({
		bind: (...bound) => prepare(sql, bound),
		first: () => Promise.resolve(sqlite.prepare(sql).get(...values) ?? null)
	});
	const database: Database = {
		prepare,
		batch: async (statements) => {
			sqlite.exec('BEGIN');
			const done = statements.map((statement) => statement.first());
			sqlite.exec('COMMIT');
			return (await Promise.all(done)).filter((row) => row !== null);
		}
	};
	const rows = () =>
		sqlite
			.prepare('SELECT day, text, language, mode, count FROM misses ORDER BY day, text')
			.all()
			.map((row) => Object.values(row).join(' '));
	return { sqlite, database, rows };
};

const post = async (
	database: Database | undefined,
	body: BodyInit | null,
	{ url = 'https://rehov.app/api/misses', method = 'POST', headers = {} } = {}
) => {
	const request = new Request(url, {
		method,
		headers: { ...home, ...headers },
		body,
		duplex: 'half'
	} as RequestInit);
	const response = await onRequest({ request, env: database ? { MISSES: database } : {} });
	return `${response.status}${await response.text()}`;
};

beforeEach(() => {
	vi.useFakeTimers({ now: new Date(`${today}T12:00:00Z`), toFake: ['Date'] });
});

afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
});

test('counts add up for each day, text, language and mode', async () => {
	const { database, rows } = store();
	expect(await post(database, `${line('ירקון')}\n${line('Rothchild', 'en', 'hard')}`)).toBe('204');
	await post(database, line('ירקון'));
	await post(database, line('ירקון', 'en'));
	expect(rows()).toEqual([
		`${today} rothchild en hard 1`,
		`${today} ירקון en normal 1`,
		`${today} ירקון he normal 2`
	]);
});

test('a text counts once in a request, in whatever language, mode or spelling it repeats', async () => {
	const { database, rows } = store();
	const repeats = ['king', 'KING', 'king!', 'ｋｉｎｇ'];
	await post(
		database,
		[...repeats.map((text) => line(text)), line('king', 'en'), line('king', 'he', 'hard')].join(
			'\n'
		)
	);
	expect(rows()).toEqual([`${today} king he normal 1`]);
});

test('the server filters again, whatever the browser sent', async () => {
	const { database, rows } = store();
	const refused = [
		line('dana@example.com'),
		line('dana＠example.com'),
		line('052-123-4567'),
		line('０５２１２３'),
		line('א'.repeat(41)),
		line('<b>'),
		line('ירקון', 'fr'),
		line('ירקון', 'he', 'easy'),
		'ירקון',
		''
	];
	expect(await post(database, refused.join('\n'))).toBe('204');
	expect(rows()).toEqual([]);
	await post(database, line("a'); DROP TABLE misses;--"));
	expect(rows()).toEqual([`${today} a drop table misses he normal 1`]);
});

test('more than 10 texts in a request are all dropped', async () => {
	const { database, rows } = store();
	await post(database, numbered(11));
	expect(rows()).toEqual([]);
	await post(database, numbered(10));
	expect(rows()).toHaveLength(10);
});

test('reading stops at 4 KB, whatever Content-Length says', async () => {
	const { database, rows } = store();
	await post(database, padded('king', 4096));
	expect(rows()).toHaveLength(1);
	await post(database, padded('long', 4097), {
		headers: { 'Content-Length': '9' }
	});
	let pulled = 0;
	const endless = new ReadableStream({
		pull: (controller) => {
			pulled += 1;
			controller.enqueue(new TextEncoder().encode(padded('endless', 1024)));
		}
	});
	expect(await post(database, endless)).toBe('204');
	expect(pulled).toBeLessThan(10);
	expect(rows()).toHaveLength(1);
});

test('only a same-origin POST to rehov.app without a privacy signal counts', async () => {
	const { database, rows } = store();
	const path = '/api/misses';
	const refused = [
		{ url: `https://geo-games.pages.dev${path}` },
		{ url: `https://www.rehov.app${path}` },
		{ url: `https://rehov.app.example.com${path}` },
		{ url: `https://rehov.app:8443${path}` },
		{ url: `https://example.com${path}`, headers: { Host: 'rehov.app' } },
		{ method: 'PUT' },
		{ headers: { Origin: 'https://example.com' } },
		{ headers: { Origin: 'null' } },
		{ headers: { Origin: '' } },
		{ headers: { 'Sec-Fetch-Site': 'cross-site' } },
		{ headers: { 'Sec-Fetch-Site': 'same-site' } },
		{ headers: { 'Sec-Fetch-Site': 'none' } },
		{ headers: { 'Sec-GPC': '1' } },
		{ headers: { DNT: '1' } }
	];
	const answers = await Promise.all(
		refused.map((options) => post(database, line('king'), options))
	);
	expect(new Set(answers)).toEqual(new Set(['204']));
	expect(await post(database, null, { method: 'GET' })).toBe('204');
	expect(rows()).toEqual([]);
	await post(database, line('king'), { headers: { 'Sec-GPC': '0', DNT: '0' } });
	expect(rows()).toHaveLength(1);
});

test('20,000 texts a day are accepted, and the next day starts again', async () => {
	const { sqlite, database, rows } = store();
	sqlite.prepare('INSERT INTO budget VALUES (?, 19998)').run(today);
	await post(database, ['one', 'two', 'three'].map((text) => line(text)).join('\n'));
	expect(rows()).toEqual([]);
	await post(database, ['one', 'two'].map((text) => line(text)).join('\n'));
	await post(database, line('four'));
	expect(rows()).toHaveLength(2);
	vi.setSystemTime(new Date('2026-12-27T00:00:00Z'));
	await post(database, line('four'));
	expect(rows().at(-1)).toBe('2026-12-27 four he normal 1');
});

test('a day is deleted once it is 8 days old', async () => {
	const { sqlite, database, rows } = store();
	for (const day of ['2026-12-17', '2026-12-18', '2026-12-19']) {
		sqlite.prepare("INSERT INTO misses VALUES (?, 'old', 'he', 'normal', 9)").run(day);
		sqlite.prepare('INSERT INTO budget VALUES (?, 1)').run(day);
	}
	await post(database, line('king'));
	expect(rows()).toEqual(['2026-12-19 old he normal 9', `${today} king he normal 1`]);
	expect(sqlite.prepare('SELECT day FROM budget').all()).toHaveLength(2);
});

test('without the database, or when it fails, the answer is the same and nothing is logged', async () => {
	const logs = (['log', 'info', 'warn', 'error', 'debug'] as const).map((level) =>
		vi.spyOn(console, level).mockImplementation(() => {})
	);
	const broken = store();
	broken.sqlite.exec('DROP TABLE misses');
	expect(await post(undefined, line('king'))).toBe('204');
	expect(await post(broken.database, line('king'))).toBe('204');
	expect(logs.flatMap((log) => log.mock.calls)).toEqual([]);
});

test('the list shows texts of the last 7 days seen at least 5 times', () => {
	const { sqlite } = store();
	const add = sqlite.prepare("INSERT INTO misses VALUES (date('now', ?), ?, ?, 'normal', ?)");
	add.run('-1 days', 'often', 'he', 3);
	add.run('-6 days', 'often', 'en', 4);
	add.run('-1 days', 'rare', 'he', 4);
	add.run('-7 days', 'past', 'he', 9);
	const listed = sqlite.prepare(readFileSync('server/top-misses.sql', 'utf8')).all();
	expect(listed.map((row) => Object.values(row))).toEqual([['often', 7]]);
});

test('no Wrangler configuration is in the repository, so none can bind a preview to the database', () => {
	const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], {
		encoding: 'utf8'
	}).split('\n');
	expect(files).toContain('server/functions/api/misses.ts');
	expect(
		files.filter((path) => /(?:^|\/)(?:wrangler\.|cloudflare\.config\.|\.wrangler\/)/u.test(path))
	).toEqual([]);
});
