import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createServer as createSecureServer } from 'node:https';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Duplex } from 'node:stream';
import { text } from 'node:stream/consumers';
import type { BoardsSite } from './boards-site.ts';

export const serve = async ({ answer }: Pick<BoardsSite, 'answer'>, port: number) => {
	const folder = mkdtempSync(join(tmpdir(), 'boards-'));
	const [key, certificate] = [join(folder, 'key.pem'), join(folder, 'certificate.pem')];
	execFileSync(
		'openssl',
		`req -x509 -newkey rsa:2048 -nodes -sha256 -days 2 -keyout ${key} -out ${certificate} -subj /CN=rehov.app -addext subjectAltName=DNS:rehov.app -addext extendedKeyUsage=serverAuth`.split(
			' '
		),
		{ stdio: 'ignore' }
	);
	const secure = createSecureServer(
		{ key: readFileSync(key), cert: readFileSync(certificate) },
		async (request, response) => {
			const found = await answer(request.url ?? '/', await text(request), {
				Origin: request.headers.origin ?? '',
				'Sec-Fetch-Site': String(request.headers['sec-fetch-site'] ?? 'same-origin')
			});
			response.writeHead(found.status, Object.fromEntries(found.headers));
			response.end(Buffer.from(await found.arrayBuffer()));
		}
	);
	const tunnels = new Set<Duplex>();
	const proxy = createServer((_, response) => response.writeHead(403).end());
	proxy.on('connect', ({ url }, socket, head) => {
		tunnels.add(socket);
		socket.on('close', () => tunnels.delete(socket));
		socket.on('error', () => socket.destroy());
		if (url !== 'rehov.app:443') return socket.end('HTTP/1.1 403 Forbidden\r\n\r\n');
		socket.write('HTTP/1.1 200 Connection Established\r\n\r\n');
		socket.unshift(head);
		return secure.emit('connection', socket);
	});
	await new Promise<void>((resolve) => {
		proxy.listen(port, '127.0.0.1', resolve);
	});
	return {
		certificate,
		close: () => {
			proxy.close();
			proxy.closeAllConnections();
			secure.closeAllConnections();
			for (const tunnel of tunnels) tunnel.destroy();
		}
	};
};
