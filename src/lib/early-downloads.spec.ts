import { readFileSync } from 'node:fs';
import { expect, test, vi } from 'vitest';
import { fetchAreas, fetchLandmarks, fetchPlaces, fetchStreets, fetchTrees } from './places';

test('all data files are asked for as their early download is, and an answer the page may not read is no file', async () => {
	const sent = vi.fn<(type: string) => boolean>(() => true);
	const asked = vi.fn<typeof fetch>(() => Promise.resolve(Response.error()));
	vi.stubGlobal('dispatchEvent', ({ type }: Event) => sent(type));
	vi.stubGlobal('navigator', { onLine: false });
	vi.stubGlobal('fetch', asked);
	const files = await Promise.all([
		fetchStreets(
			() => {},
			() => {}
		),
		fetchAreas(),
		fetchTrees(),
		fetchPlaces(),
		fetchLandmarks()
	]);
	vi.unstubAllGlobals();
	expect(files).toEqual(Array.from({ length: 5 }));
	expect(sent.mock.calls).toEqual(Array.from({ length: 5 }, () => ['vite:preloadError']));
	expect(asked.mock.calls).toEqual(
		['streets', 'areas', 'trees', 'places', 'landmarks'].map((name) => [
			expect.stringMatching(new RegExp(`^/[^/].*${name}\\.json`, 'u')),
			{ mode: 'no-cors', credentials: 'include' }
		])
	);
});

test('only the five files of the build are asked for with these settings', () => {
	const source = readFileSync('src/lib/places.ts', 'utf8');
	const addresses = [...source.matchAll(/\bfetchData\(\s*(\w+Url),/gu)].map(
		([, address]) => address
	);
	expect(addresses).toHaveLength(5);
	for (const address of addresses)
		expect(source).toMatch(new RegExp(`import ${address} from '#static/\\w+\\.json\\?url`, 'u'));
	expect(source.match(/\bfetchData\b/gu)).toHaveLength(6);
	expect(source).toContain('\nconst fetchData = ');
});
