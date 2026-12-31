import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import type { Database, Statement } from './functions/api/misses.ts';

export const localDatabase = () => {
	const sqlite = new DatabaseSync(':memory:');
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
	return { sqlite, database };
};
