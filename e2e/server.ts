import { once } from 'node:events';
import { createServer } from 'node:http';
import { fileAt } from '../phones/boards-site';
import { send } from '../phones/requests';

export const listening = async (
	port: number,
	answer: (path: string, body?: string, headers?: Record<string, string>) => Promise<Response>
) => {
	const server = createServer(async ({ url = '/', headers }, response) =>
		send(await answer(url, '', { Origin: headers.origin ?? '' }), response)
	);
	server.listen(port);
	await once(server, 'listening');
	return { server, home: `http://localhost:${port}/` };
};

export const build = (path: string) => fileAt(path, 'build');
