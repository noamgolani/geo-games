import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import type { Database, Statement } from './functions/api/misses.ts';

export const localDatabase = () => {
	const sqlite = new DatabaseSync(':memory:');
	const prepared = new Map<Statement, () => object[]>();
	const prepare = (sql: string, values: SQLInputValue[] = []): Statement => {
		const all = () => sqlite.prepare(sql).all(...values);
		const statement: Statement = {
			bind: (...bound) => prepare(sql, bound),
			first: () => Promise.resolve(all()[0] ?? null)
		};
		prepared.set(statement, all);
		return statement;
	};
	const batch = <Row extends object>(statements: Statement[]) => {
		sqlite.exec('BEGIN');
		try {
			const done = statements.map((statement) => ({
				results: (prepared.get(statement)?.() ?? []) as Row[]
			}));
			sqlite.exec('COMMIT');
			return Promise.resolve(done);
		} catch (error) {
			sqlite.exec('ROLLBACK');
			return Promise.reject(error);
		}
	};
	const database: Database = { prepare, batch };
	return { sqlite, database };
};
