import { once } from 'node:events';
import { connect, type Socket } from 'node:net';
import { connect as connectSecurely } from 'node:tls';
import { expect, test } from 'vitest';
import { serve } from './boards-server.ts';

const port = 18_443;

const opened = async (host: string, allowHalfOpen = false) => {
	const server = await serve({ answer: () => Promise.resolve(new Response()) }, port);
	const socket = connect({ port, host: '127.0.0.1', allowHalfOpen });
	socket.write(`CONNECT ${host}:443 HTTP/1.1\r\n\r\n`);
	const [answer] = await once(socket, 'data');
	return { server, socket, answer: String(answer) };
};

const closed = (socket: Socket) =>
	new Promise((resolve) => {
		socket.on('error', () => socket.destroy());
		socket.on('close', () => resolve('closed'));
	});

test('a refused address that keeps its connection open does not outlive the server', async () => {
	const { server, socket, answer } = await opened('example.com', true);
	expect(answer).toContain('403');
	const end = closed(socket);
	server.close();
	const writing = setInterval(() => socket.write('still here'), 20);
	await expect(end).resolves.toBe('closed');
	clearInterval(writing);
});

test('a tunnel that never starts TLS does not outlive the server', async () => {
	const { server, socket, answer } = await opened('rehov.app');
	expect(answer).toContain('200');
	const end = closed(socket);
	server.close();
	await expect(end).resolves.toBe('closed');
});

test('a tunnel that never sends a request does not outlive the server', async () => {
	const { server, socket } = await opened('rehov.app');
	const secure = connectSecurely({ socket, rejectUnauthorized: false });
	await once(secure, 'secureConnect');
	const end = closed(secure);
	server.close();
	await expect(end).resolves.toBe('closed');
});
