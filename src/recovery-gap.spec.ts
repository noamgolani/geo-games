import { expect, test } from 'vitest';
import { appOf, streets, total, visit, type Answer } from './recovery-visit.ts';

const randomFrom = (seed: number) => {
	let state = seed;
	return () => {
		state = (state * 48_271) % 2_147_483_647;
		return state / 2_147_483_647;
	};
};

const filesIn = (version: string) =>
	['app', 'start', 'game', 'map'].map((name) => `./_app/immutable/entry/${name}.${version}.js`);

const pageOf = (version: string) =>
	`<link rel="preload" href="${streets}" as="fetch">${filesIn(version)
		.slice(0, 3)
		.map((file) => `<link href="${file}" rel="modulepreload">`)
		.join('')}`;

const mixedSite = (random: () => number, newShare: number, gap: number) => {
	const kept = new Set<string>();
	const deployment = (now: number) => (now >= gap || random() < newShare ? 'two' : 'one');
	const get = (url: string, now: number): Answer => {
		const version = deployment(now);
		if (url === 'https://game.test/') return { ok: true, page: pageOf(version) };
		const ok = kept.has(url) || url === streets || filesIn(version).includes(url);
		if (ok) kept.add(url);
		return { ok };
	};
	const open = (now: number) => {
		const own = deployment(now);
		return { own, loaded: filesIn(own).filter((file) => get(file, now).ok).length === 4 };
	};
	return { get, open };
};

type Site = ReturnType<typeof mixedSite>;

const playFrom = async (
	site: Site,
	now: number,
	storage = new Map<string, string>()
): Promise<{ ends: string; reloaded: string }> => {
	const { own, loaded } = site.open(now);
	const reloaded = storage.get('reloaded') ?? '';
	if (loaded) return { ends: 'game', reloaded };
	const waits: number[] = [];
	const answer = (url: string, spent: number) => site.get(url, now + spent);
	const { reloads } = await visit({ own, asked: filesIn(own), storage, waits, answer });
	return reloads === 0 ? { ends: 'notice', reloaded } : playFrom(site, now + total(waits), storage);
};

test('answers from two versions in turn for 49 seconds end on the game, with at most two reloads for each', async () => {
	const players = [0.2, 0.5, 0.8, 0.95, 1].flatMap((newShare) =>
		Array.from({ length: 200 }, (_, player) => {
			const random = randomFrom(player * 7919 + 1);
			return playFrom(mixedSite(random, newShare, 49_000), random() * 49_000);
		})
	);
	const played = await Promise.all(players);
	expect(played.filter(({ ends }) => ends !== 'game')).toEqual([]);
	const most = (version: string) =>
		Math.max(...played.map(({ reloaded }) => reloaded.split(appOf(version)).length - 1));
	expect([most('one'), most('two')]).toEqual([2, 2]);
});
