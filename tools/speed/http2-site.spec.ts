import { once } from 'node:events';
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { connect } from 'node:http2';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buffer } from 'node:stream/consumers';
import { brotliDecompressSync, gunzipSync } from 'node:zlib';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { http2Site, type Encoding } from './http2-site.ts';

const folder = mkdtempSync(join(tmpdir(), 'site-'));
const page = '<p>שלום</p>'.repeat(50);
const worker = '/_app/immutable/workers/worker.abc.mjs';

beforeAll(() => {
	mkdirSync(join(folder, '_app/immutable/workers'), { recursive: true });
	writeFileSync(join(folder, 'index.html'), page);
	writeFileSync(join(folder, worker), 'self');
	writeFileSync(join(folder, 'font.woff2'), 'font');
});

afterAll(() => rmSync(folder, { recursive: true }));

const unpack = (body: Buffer, encoding?: string) => {
	if (encoding === 'br') return brotliDecompressSync(body);
	return encoding === 'gzip' ? gunzipSync(body) : body;
};

const keysLeft = () => readdirSync(tmpdir()).filter((name) => name.startsWith('http2-'));

const visited = async (encoding: Encoding, paths: string[]) => {
	const site = await http2Site(folder, encoding);
	const client = connect(site.address, { ca: site.certificate });
	const answers = await Promise.all(
		paths.map(async (path) => {
			const stream = client.request({ ':path': path });
			const [headers] = await once(stream, 'response');
			const body = unpack(await buffer(stream), headers['content-encoding']).toString();
			return { headers, body };
		})
	);
	const closed = once(client, 'close');
	site.close();
	await closed;
	return { answers, asked: site.asked, keyHash: site.keyHash };
};

test.each(['br', 'gzip'] as const)(
	'sends the page over HTTP/2 packed with %s',
	async (encoding) => {
		const { answers, asked } = await visited(encoding, ['/']);
		expect(asked).toStrictEqual([{ path: '/', protocol: 'h2' }]);
		expect(answers[0]?.headers).toMatchObject({
			':status': 200,
			'content-type': 'text/html',
			'content-encoding': encoding,
			'cache-control': 'public, max-age=0, must-revalidate'
		});
		expect(answers[0]?.body).toBe(page);
	}
);

test('keeps hashed files for a year, sends fonts as they are and has no other files', async () => {
	const { answers } = await visited('br', [worker, '/font.woff2', '/../package.json']);
	expect(answers[0]?.headers['cache-control']).toBe('public, max-age=31536000, immutable');
	expect(answers[1]?.headers['content-encoding']).toBeUndefined();
	expect(answers[1]?.body).toBe('font');
	expect(answers[2]?.headers[':status']).toBe(404);
});

test('makes a new key each time and leaves no key behind', async () => {
	const before = keysLeft();
	const first = await visited('br', ['/']);
	const second = await visited('br', ['/']);
	expect(first.keyHash).toMatch(/^[\w+/]{43}=$/u);
	expect(second.keyHash).not.toBe(first.keyHash);
	expect(keysLeft()).toStrictEqual(before);
});
