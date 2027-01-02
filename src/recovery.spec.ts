import { expect, test } from 'vitest';
import { appOf, streets, total, visit } from './recovery-visit.ts';

const reloadedOnce = () => new Map([['reloaded', appOf('one')]]);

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

test('files that stay missing give the notice after 8 seconds and no reload, and it looks until 53', async () => {
	const waits: number[] = [];
	const toldAt: number[] = [];
	expect(await visit({ filesOk: false, waits, toldAt })).toEqual({ reloads: 0, told: true });
	expect(toldAt).toEqual([8000]);
	expect(waits).toEqual([1000, 2000, 5000, 15_000, 30_000]);
});

test('files that arrive behind the notice load the game', async () => {
	const toldAt: number[] = [];
	const waits: number[] = [];
	expect(await visit({ missingFor: 20_000, waits, toldAt })).toEqual({ reloads: 1, told: true });
	expect(toldAt).toEqual([8000]);
	expect(total(waits)).toBe(23_000);
});

test('the second reload waits for the files this page asked for, or for the end of the gap', async () => {
	const late = 'https://game.test/_app/immutable/chunks/map.js';
	const page = { missing: late, asked: [late, 'https://game.test/favicon.svg'] };
	const waits: number[] = [];
	const toldAt: number[] = [];
	expect(await visit({ ...page, storage: reloadedOnce(), waits, toldAt })).toEqual({
		reloads: 1,
		told: true
	});
	expect(toldAt).toEqual([6000]);
	expect(total(waits)).toBe(51_000);
	const soon: number[] = [];
	await visit({ asked: [late], storage: reloadedOnce(), waits: soon });
	expect(soon).toEqual([6000]);
});

test('a running game looks no longer than 8 seconds', async () => {
	const event = 'vite:preloadError';
	const waits: number[] = [];
	const gone = { event, map: 'drawn', served: 'two', filesOk: false, waits } as const;
	expect(await visit(gone)).toEqual({ reloads: 0, told: false });
	expect(waits).toEqual([1000, 2000, 5000]);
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

test('a start with no names after 30 seconds says it is still loading, and stops when they arrive', async () => {
	const held = { event: '', named: 31_000 };
	expect(await visit({ ...held, open: 29_999 })).toEqual({ reloads: 0, told: false });
	expect(await visit({ ...held, open: 30_000 })).toEqual({ reloads: 0, told: 'slow' });
	expect(await visit({ ...held, open: 31_000 })).toEqual({ reloads: 0, told: false });
});

test('a game with its names never says it is still loading', async () => {
	const toldAt: number[] = [];
	await visit({ event: '', named: 2300, open: 60_000, toldAt });
	expect(toldAt).toEqual([]);
});

test('a file that fails says the game did not load, before and after the words for a slow start', async () => {
	const failed = { reloads: 0, told: true };
	const toldAt: number[] = [];
	expect(await visit({ filesOk: false, open: 40_000 })).toEqual(failed);
	expect(await visit({ filesOk: false, open: 27_000, toldAt })).toEqual(failed);
	expect(await visit({ blocked: true, stay: 60_000 })).toEqual(failed);
	expect(toldAt).toEqual([8000]);
});
