import { execFileSync } from 'node:child_process';
import { createHash, X509Certificate } from 'node:crypto';
import { once } from 'node:events';
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { createSecureServer, type Http2Session } from 'node:http2';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { brotliCompressSync, constants, gzipSync } from 'node:zlib';

const textTypes = new Map([
	['.css', 'text/css'],
	['.html', 'text/html'],
	['.js', 'text/javascript'],
	['.json', 'application/json'],
	['.mjs', 'text/javascript'],
	['.svg', 'image/svg+xml']
]);

const pack = {
	br: (file: Uint8Array) =>
		brotliCompressSync(file, { params: { [constants.BROTLI_PARAM_QUALITY]: 4 } }),
	gzip: (file: Uint8Array) => gzipSync(file)
};

export type Encoding = keyof typeof pack;

const keyPair = () => {
	const folder = mkdtempSync(join(tmpdir(), 'http2-'));
	const [key, certificate] = [join(folder, 'key.pem'), join(folder, 'certificate.pem')];
	try {
		execFileSync(
			'openssl',
			`req -x509 -newkey rsa:2048 -nodes -sha256 -days 2 -keyout ${key} -out ${certificate} -subj /CN=localhost -addext subjectAltName=IP:127.0.0.1`.split(
				' '
			),
			{ stdio: 'ignore' }
		);
		return { key: readFileSync(key), cert: readFileSync(certificate) };
	} finally {
		rmSync(folder, { recursive: true });
	}
};

const filesOf = (folder: string, encoding: Encoding) =>
	new Map(
		readdirSync(folder, { recursive: true, encoding: 'utf8' })
			.filter((path) => statSync(join(folder, path)).isFile())
			.map((path) => {
				const file = readFileSync(join(folder, path));
				const type = textTypes.get(extname(path));
				const headers = {
					'content-type': type ?? 'application/octet-stream',
					'cache-control': path.startsWith('_app/immutable/')
						? 'public, max-age=31536000, immutable'
						: 'public, max-age=0, must-revalidate',
					'access-control-allow-origin': '*'
				};
				return [
					path === 'index.html' ? '/' : `/${path}`,
					type
						? { headers: { ...headers, 'content-encoding': encoding }, body: pack[encoding](file) }
						: { headers, body: file }
				] as const;
			})
	);

export const http2Site = async (folder: string, encoding: Encoding) => {
	const files = filesOf(folder, encoding);
	const pair = keyPair();
	const asked: { path: string; protocol: string }[] = [];
	const sessions = new Set<Http2Session>();
	const server = createSecureServer(pair, ({ url, stream }, response) => {
		asked.push({ path: url, protocol: stream.session?.alpnProtocol ?? '' });
		const found = files.get(url);
		response.writeHead(found ? 200 : 404, found?.headers);
		response.end(found?.body ?? '');
	});
	server.on('session', (session) => {
		sessions.add(session);
		session.on('close', () => sessions.delete(session));
	});
	server.listen(0, '127.0.0.1');
	await once(server, 'listening');
	const { port } = server.address() as AddressInfo;
	const publicKey = new X509Certificate(pair.cert).publicKey.export({
		type: 'spki',
		format: 'der'
	});
	return {
		address: `https://127.0.0.1:${port}`,
		keyHash: createHash('sha256').update(publicKey).digest('base64'),
		certificate: pair.cert,
		asked,
		close: () => {
			server.close();
			for (const session of sessions) session.destroy();
		}
	};
};
