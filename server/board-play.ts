import { readFileSync } from 'node:fs';
import { onRequest } from './functions/api/boards.ts';
import { localDatabase } from './local-database.ts';

export const start = new Date('2027-01-10T12:00:00Z').getTime();

export const secretOf = (person: number): string => {
	const bytes = Buffer.alloc(32);
	bytes.writeUInt32BE(person);
	return bytes.toString('base64url');
};

export const post = (body: BodyInit, headers: Record<string, string> = {}): Request =>
	new Request('https://rehov.app/api/boards', {
		method: 'POST',
		headers: { Origin: 'https://rehov.app', 'CF-Connecting-IP': '192.0.2.1', ...headers },
		body
	});

const tables = ['players', 'boards', 'members', 'budget', 'addresses'];

export const boardTables = () => {
	const { sqlite, database } = localDatabase();
	sqlite.exec(readFileSync('server/create-board-tables.sql', 'utf8'));
	const all = (sql: string) => sqlite.prepare(sql).all();
	const rows = () => Object.fromEntries(tables.map((name) => [name, all(`SELECT * FROM ${name}`)]));
	const reply = async (request: Request) => {
		const response = await onRequest({ request, env: { BOARDS: database } });
		return response.json();
	};
	const ask = (
		person: number,
		action: string,
		more: Record<string, string | number[]> = {},
		address = `192.0.2.${person % 250}`
	) =>
		reply(
			post(
				JSON.stringify({
					action,
					secret: secretOf(person),
					nickname: `player ${String.fromCodePoint(97 + (person % 26), 97 + Math.floor(person / 26))}`,
					score: [10, 1000, 5, 500],
					...more
				}),
				{ 'CF-Connecting-IP': address }
			)
		);
	return { sqlite, database, all, rows, reply, ask };
};
