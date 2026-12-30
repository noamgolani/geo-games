import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { expect, test } from 'vitest';

const script = /<script>(.*?)<\/script>/su.exec(readFileSync('src/app.html', 'utf8'))?.[1] ?? '';
const appOf = (version: string) => `./_app/immutable/entry/app.${version}.js`;
const streets = '/_app/immutable/assets/streets.4rNlPuHW.json';
const pageOf = (version: string) =>
	`<link rel="preload" href="${streets}" as="fetch"><link href="${appOf(version)}" rel="modulepreload">`;

type Visit = {
	event?: string;
	linked?: boolean;
	map?: 'drawn' | 'failed';
	stays?: boolean;
	served?: string;
	filesOk?: boolean;
	missing?: string;
	missingFor?: number;
	waits?: number[];
	offline?: boolean;
	storage?: Map<string, string>;
	blocked?: boolean;
};

const network =
	({
		served,
		filesOk,
		missing,
		offline
	}: Pick<Visit, 'served' | 'filesOk' | 'missing' | 'offline'>) =>
	(url: string) =>
		offline
			? Promise.reject(new TypeError('Failed to fetch'))
			: Promise.resolve({
					ok: url === 'https://game.test/' || (filesOk && url !== missing),
					text: () => Promise.resolve(pageOf(served ?? ''))
				});

const total = (waits: number[]) => waits.reduce((sum, wait) => sum + wait, 0);

const timer = (waits: number[]) => (done: () => void, wait: number) => {
	waits.push(wait);
	setTimeout(done, 0);
};

const link = { getAttribute: () => appOf('one') };

const visit = async ({
	event = 'unhandledrejection',
	linked = true,
	map,
	stays = false,
	served = 'one',
	filesOk = true,
	missing,
	missingFor = 0,
	waits = [],
	offline = false,
	storage = new Map<string, string>(),
	blocked = false
}: Visit) => {
	const handlers = new Map<string, () => void>();
	const button = { addEventListener: () => {} };
	const notice = { hidden: true, querySelector: () => button };
	const found = new Map<string, object>([
		['.unloaded', notice],
		...(linked ? [['link[href*="/entry/app."]', link] as const] : []),
		...(map ? [['.map', { hasAttribute: () => map === 'failed' }] as const] : [])
	]);
	let reloads = 0;
	const context = {
		document: { querySelector: (selector: string) => found.get(selector) ?? null },
		location: { href: 'https://game.test/', reload: () => (reloads += 1) },
		AbortSignal,
		Event,
		dispatchEvent: () => !stays,
		setTimeout: timer(waits),
		fetch: (url: string) =>
			network({ served, filesOk: filesOk && total(waits) >= missingFor, missing, offline })(url),
		addEventListener: (name: string, handler: () => void) => handlers.set(name, handler)
	};
	Object.defineProperty(context, 'sessionStorage', {
		get: () => {
			if (blocked) throw new Error('storage blocked');
			return {
				getItem: (key: string) => storage.get(key) ?? null,
				setItem: (key: string, value: string) => storage.set(key, value)
			};
		}
	});
	runInNewContext(script, context);
	handlers.get(event)?.();
	await new Promise((done) => {
		setTimeout(done, 40);
	});
	return { reloads, told: !notice.hidden };
};

test('a page that keeps failing reloads after 1 second, again after 6, and then says so', async () => {
	const storage = new Map<string, string>();
	const waits: number[] = [];
	expect(await visit({ storage, waits })).toEqual({ reloads: 1, told: false });
	expect(waits).toEqual([1000]);
	expect(await visit({ storage, waits })).toEqual({ reloads: 1, told: false });
	expect(waits).toEqual([1000, 6000]);
	expect(await visit({ storage, waits })).toEqual({ reloads: 0, told: true });
	expect(waits).toEqual([1000, 6000]);
});

test('a page with no app script link also stops after two reloads', async () => {
	const storage = new Map<string, string>();
	const page = { linked: false, storage };
	expect(await visit(page)).toEqual({ reloads: 1, told: false });
	expect(await visit(page)).toEqual({ reloads: 1, told: false });
	expect(await visit(page)).toEqual({ reloads: 0, told: true });
});

test('it does not reload into a page whose files are missing, or with no network', async () => {
	expect(await visit({ filesOk: false })).toEqual({ reloads: 0, told: true });
	expect(await visit({ missing: appOf('one') })).toEqual({ reloads: 0, told: true });
	expect(await visit({ missing: streets })).toEqual({ reloads: 0, told: true });
	expect(await visit({ offline: true })).toEqual({ reloads: 0, told: true });
});

test('it looks after 1, 3 and 8 seconds, so files missing for 6 seconds still load', async () => {
	const waits: number[] = [];
	expect(await visit({ missingFor: 6000, waits })).toEqual({ reloads: 1, told: false });
	expect(waits).toEqual([1000, 2000, 5000]);
});

test('with storage blocked it cannot count reloads, so it only says so', async () => {
	expect(await visit({ blocked: true })).toEqual({ reloads: 0, told: true });
});

test('with storage full it cannot count reloads, so it only says so', async () => {
	const storage = new Map<string, string>();
	storage.set = () => {
		throw new Error('storage full');
	};
	expect(await visit({ storage })).toEqual({ reloads: 0, told: true });
});

test('a rejected promise in a running game changes nothing', async () => {
	expect(await visit({ map: 'drawn', served: 'two' })).toEqual({ reloads: 0, told: false });
});

test('a later script that fails reloads a running game only when a new version is out', async () => {
	const event = 'vite:preloadError';
	expect(await visit({ event, map: 'drawn' })).toEqual({ reloads: 0, told: false });
	expect(await visit({ event, map: 'drawn', served: 'two' })).toEqual({ reloads: 1, told: false });
});

test('a later script that fails after the reloads does not say the game did not load', async () => {
	const storage = new Map([['reloaded', appOf('one').repeat(2)]]);
	const event = 'vite:preloadError';
	expect(await visit({ event, map: 'drawn', storage })).toEqual({ reloads: 0, told: false });
});

test('a map library that fails to load reloads the page', async () => {
	const event = 'vite:preloadError';
	expect(await visit({ event, map: 'failed' })).toEqual({ reloads: 1, told: false });
});

test('the page does not reload while the game asks it to stay', async () => {
	const storage = new Map<string, string>();
	const event = 'vite:preloadError';
	const late = { event, served: 'two', stays: true, storage };
	expect(await visit({ ...late, map: 'drawn' })).toEqual({ reloads: 0, told: false });
	expect(await visit({ ...late, map: 'failed' })).toEqual({ reloads: 0, told: true });
	expect(storage.size).toBe(0);
});
