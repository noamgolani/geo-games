import type { Database } from './misses.ts';

const allowed = ({ method, url, headers }: Request): boolean =>
	method === 'POST' &&
	new URL(url).host === 'rehov.app' &&
	headers.get('Origin') === 'https://rehov.app';

const answers = async (database: Database) =>
	(await database.prepare('SELECT 1 AS one').first()) !== null;

export const onRequest = async ({
	request,
	env
}: {
	request: Request;
	env: { BOARDS?: Database };
}): Promise<Response> => {
	let boards = false;
	try {
		boards = env.BOARDS !== undefined && allowed(request) && (await answers(env.BOARDS));
	} catch {}
	return Response.json(
		{ boards },
		{
			status: boards ? 200 : 403,
			headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }
		}
	);
};
