import { missText } from '../../../src/lib/miss-text.ts';

export type Statement = {
	bind: (...values: (string | number)[]) => Statement;
	first: () => Promise<object | null>;
};

export type Database = {
	prepare: (sql: string) => Statement;
	batch: (statements: Statement[]) => Promise<object[]>;
};

const mostBytes = 4096;

const perRequest = 10;

const perDay = 20_000;

const languages = new Set(['he', 'en']);

const modes = new Set(['normal', 'hard']);

const allowed = ({ method, url, headers }: Request): boolean =>
	method === 'POST' &&
	new URL(url).host === 'rehov.app' &&
	headers.get('Origin') === 'https://rehov.app' &&
	(headers.get('Sec-Fetch-Site') ?? 'same-origin') === 'same-origin' &&
	headers.get('Sec-GPC') !== '1' &&
	headers.get('DNT') !== '1';

const bodyOf = async (request: Request): Promise<string> => {
	const decoder = new TextDecoder();
	let size = 0;
	let body = '';
	for await (const chunk of request.body ?? []) {
		size += chunk.length;
		if (size > mostBytes) return '';
		body += decoder.decode(chunk, { stream: true });
	}
	return body + decoder.decode();
};

const missesIn = (body: string): Map<string, [string, string]> => {
	const misses = new Map<string, [string, string]>();
	const lines = body.split('\n');
	if (lines.length > perRequest) return misses;
	for (const line of lines) {
		const [language = '', mode = '', typed = ''] = line.split('\t');
		const text = missText(typed);
		if (text !== undefined && languages.has(language) && modes.has(mode) && !misses.has(text))
			misses.set(text, [language, mode]);
	}
	return misses;
};

const count = async (request: Request, database: Database) => {
	const misses = missesIn(await bodyOf(request));
	if (misses.size === 0) return;
	const today = new Date().toISOString().slice(0, 10);
	const reserved = await database
		.prepare(
			'INSERT INTO budget (day, used) VALUES (?1, ?2) ON CONFLICT (day) DO UPDATE SET used = used + ?2 WHERE used + ?2 <= ?3 RETURNING used'
		)
		.bind(today, misses.size, perDay)
		.first();
	if (!reserved) return;
	const add = database.prepare(
		'INSERT INTO misses (day, text, language, mode, count) VALUES (?1, ?2, ?3, ?4, 1) ON CONFLICT (day, text, language, mode) DO UPDATE SET count = count + 1'
	);
	await database.batch([
		database.prepare("DELETE FROM misses WHERE day <= date(?1, '-8 days')").bind(today),
		database.prepare("DELETE FROM budget WHERE day <= date(?1, '-8 days')").bind(today),
		...[...misses].map(([text, [language, mode]]) => add.bind(today, text, language, mode))
	]);
};

export const onRequest = async ({
	request,
	env
}: {
	request: Request;
	env: { MISSES?: Database };
}): Promise<Response> => {
	try {
		if (env.MISSES && allowed(request)) await count(request, env.MISSES);
	} catch {}
	return new Response(null, { status: 204 });
};
