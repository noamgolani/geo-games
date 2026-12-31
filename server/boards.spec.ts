import { expect, test } from 'vitest';
import { onRequest } from './functions/api/boards.ts';
import type { Database } from './functions/api/misses.ts';
import { localDatabase } from './local-database.ts';

const ask = async (
	database: Database | null,
	{ url = 'https://rehov.app/api/boards', method = 'POST', origin = 'https://rehov.app' } = {}
) => {
	const request = new Request(url, { method, headers: { Origin: origin } });
	const response = await onRequest({ request, env: database ? { BOARDS: database } : {} });
	expect(response.headers.get('Cache-Control')).toBe('no-store');
	expect(response.headers.get('X-Content-Type-Options')).toBe('nosniff');
	return [response.status, await response.json()];
};

test('a POST from rehov.app gets the answer of the database', async () => {
	expect(await ask(localDatabase().database)).toEqual([200, { boards: true }]);
});

test('another address, origin or method, no database or a broken one is refused in JSON', async () => {
	const { sqlite, database } = localDatabase();
	const refused = [
		{ url: 'https://geo-games.pages.dev/api/boards' },
		{ url: 'https://rehov.app.example.com/api/boards' },
		{ origin: 'https://example.com' },
		{ method: 'GET' }
	];
	const answers = await Promise.all(refused.map((options) => ask(database, options)));
	answers.push(await ask(null));
	sqlite.close();
	answers.push(await ask(database));
	expect(answers).toEqual(Array.from({ length: 6 }, () => [403, { boards: false }]));
});
