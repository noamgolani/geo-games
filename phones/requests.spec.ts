import { setTimeout as wait } from 'node:timers/promises';
import { expect, test } from 'vitest';
import { countRequests, faultsOf, visits, type Visit } from './requests.ts';

const assets = ['areas', 'landmarks', 'neighbourhoods', 'places', 'streets', 'trees'].map(
	(name) => `/_app/immutable/assets/${name}.C--kOi92.json`
);
const worker = '/_app/immutable/workers/maplibre-gl-worker-hormvsGP.js';
const library = 'x'.repeat(500_001);
const [areas = '', landmarks = ''] = assets;

const played = async (visit: Visit, files: string[], extra: string[] = []) => {
	const site = countRequests(
		(path) => Promise.resolve(new Response(path.includes('/chunks/') ? library : '0123456789')),
		50
	);
	const ask = async (path: string, origin = '') =>
		(await site.answer(`/${visit}${path}`, '', { Origin: origin })).text();
	const game = ask('/_app/immutable/nodes/2.abc.js').then(() => ask('/game-asks'));
	const chunk = wait(20).then(() => ask('/_app/immutable/chunks/abc.js'));
	const bodies = await Promise.all([...files, ...extra].map((path) => ask(path, 'https://here')));
	await game;
	expect(await chunk).toBe(library);
	await ask('/worker-starts');
	expect(new Set(bodies)).toEqual(new Set(['0123456789']));
	return { seen: site.seen[visit], faults: await site.faults(visit, 0) };
};

test.each(visits)(
	'one request for each file is no fault in the visit %s, and two are',
	async (visit) => {
		const [once, twice] = await Promise.all([
			played(visit, [...assets, worker]),
			played(visit, [...assets, worker], [landmarks])
		]);
		expect(once.faults).toEqual([]);
		expect(once.seen.files.streets).toEqual([
			{
				asked: expect.any(Number),
				origin: 'https://here',
				bytes: 10,
				ended: expect.any(Number)
			}
		]);
		expect(twice.faults).toEqual([`${visit}: landmarks was asked for 2 times, not once`]);
	}
);

test('a file that is never asked for is a fault', async () => {
	const { faults } = await played('during', [...assets.filter((path) => path !== areas), worker]);
	expect(faults).toEqual(['during: areas was asked for 0 times, not once']);
});

test.each([
	['during', 11],
	['after', 10],
	['held', 9]
] as const)(
	'a visit that never loads the game is a fault for every file %s',
	async (visit, count) => {
		const site = countRequests(() => Promise.resolve(new Response('')), 50);
		expect(await site.faults(visit, 0)).toHaveLength(count);
	}
);

test.each([
	['during', 'after', []],
	['after', 'during', ['during: the map library was not asked for before the streets had ended']]
] as const)(
	'a game that asks %s the early download is a fault for the visit %s',
	async (real, other, more) => {
		const { seen } = await played(real, [...assets, worker]);
		expect(faultsOf(other, seen)).toEqual([
			`${other}: the game did not ask ${other} the early download of the streets`,
			...more
		]);
	}
);

test('a worker that starts before its early download has ended is a fault', async () => {
	const { seen } = await played('held', [...assets, worker]);
	expect(faultsOf('held', seen)).toEqual([]);
	seen.workerStarts = [-1];
	expect(faultsOf('held', seen)).toEqual([
		'held: the worker did not start after its early download'
	]);
});

const took = ({ seen }: Awaited<ReturnType<typeof played>>) => {
	const [sent] = seen.files.worker ?? [];
	return (sent?.ended ?? 0) - (sent?.asked ?? 0);
};

test('the end of the worker file is held back in the visit held alone', async () => {
	const [held, after] = await Promise.all([
		played('held', [...assets, worker]),
		played('after', [...assets, worker])
	]);
	expect(took(held)).toBeGreaterThanOrEqual(70);
	expect(took(after)).toBeLessThan(70);
});

test('a file that is not sent to its end is a fault', async () => {
	const { seen } = await played('during', [...assets, worker]);
	seen.files.trees = [{ asked: 1, origin: 'none', bytes: 5 }];
	expect(faultsOf('during', seen)).toEqual(['during: trees was not sent to its end']);
});

test('a visit in a folder counts only the requests of that folder', async () => {
	const html = '<head></head><script src="/_app/immutable/entry/app.js"></script>';
	const site = countRequests(() => Promise.resolve(new Response(html)), 50, '2/');
	const page = await (await site.answer('/2/during/')).text();
	expect(page).toContain('"/2/during/_app/immutable/entry/app.js"');
	expect(page).toContain('src="/2/during/game-asks.js"');
	const script = await (await site.answer('/2/during/game-asks.js')).text();
	expect(script).toContain("ask('/2/during/game-asks')");
	expect(script).toContain("ask('/2/during/worker-starts')");
	await site.answer(`/2/during${worker}`);
	await site.answer(`/during${worker}`);
	expect(site.seen.during.files.worker).toHaveLength(1);
});
