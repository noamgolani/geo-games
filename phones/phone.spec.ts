import { once } from 'node:events';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { text } from 'node:stream/consumers';
import { afterEach, expect, test, vi } from 'vitest';
import { keep, newSession } from './phone.ts';

const phoneAt = (...origins: (string | Error)[]) => {
	const phone = {
		address: 'https://rehov.app',
		saves: 0,
		run: <T>(save: () => T) => {
			const origin = origins[Math.min(phone.saves, origins.length - 1)];
			phone.saves += 1;
			if (origin instanceof Error) return Promise.reject(origin);
			vi.stubGlobal('location', { origin });
			return Promise.resolve(save());
		}
	};
	return phone;
};

const save = () => location.origin;

afterEach(() => vi.unstubAllGlobals());

test('a value is saved again until the page is at the right address, and then no more', async () => {
	const phone = phoneAt(new Error('no page'), 'http://localhost:4173', 'https://rehov.app');
	const log = vi.spyOn(console, 'log').mockReturnValue();
	await keep(phone, save);
	expect(phone.saves).toBe(3);
	expect(log.mock.calls.flat()).toEqual([
		'Saved at "Error: no page", not yet at "https://rehov.app"',
		'Saved at "http://localhost:4173", not yet at "https://rehov.app"'
	]);
	log.mockRestore();
});

test('a page that stays at another address stops the run and names both', async () => {
	await expect(keep(phoneAt('http://localhost:4173'), save, 0)).rejects.toThrow(
		'The page that saves is at "http://localhost:4173", not at "https://rehov.app"'
	);
});

const wanted = { capabilities: { alwaysMatch: { platformName: 'iOS' } } };

const sessionFrom = async (status: number, value: Record<string, string>) => {
	const bodies: string[] = [];
	const server = createServer(async (request, response) => {
		bodies.push(`${request.method} ${request.url} ${await text(request)}`);
		response.writeHead(status).end(JSON.stringify({ value }));
	}).listen(0, '127.0.0.1');
	await once(server, 'listening');
	const { port } = server.address() as AddressInfo;
	const [session] = await Promise.allSettled([
		newSession(`http://127.0.0.1:${port}/session`, wanted)
	]);
	server.close();
	return { session, bodies };
};

test('a new session is asked for once and its answer is returned', async () => {
	const { session, bodies } = await sessionFrom(200, { sessionId: 'x' });
	expect(session).toEqual({ status: 'fulfilled', value: { sessionId: 'x' } });
	expect(bodies).toEqual([`POST /session ${JSON.stringify(wanted)}`]);
});

test('a refused session fails with the reason Appium gives', async () => {
	const message = 'The remote debugger did not return any connected web applications';
	const { session } = await sessionFrom(500, { error: 'unknown error', message });
	expect(session).toEqual({
		status: 'rejected',
		reason: new Error(`POST : unknown error: ${message}`)
	});
});

test('an Appium that is not there is an error', async () => {
	await expect(newSession('http://127.0.0.1:1/session', wanted)).rejects.toThrow('ECONNREFUSED');
});
