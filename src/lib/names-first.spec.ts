import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { guess, loadProgress, matcher, namer, newProgress, score, withTouch } from './engine';
import type { NameFile } from './streets';

const text = readFileSync('static/streets.json', 'utf8');
const bytes = new TextEncoder().encode(text);
const parts = [
	'totalKm',
	'streetCount',
	'he',
	'en',
	'metres',
	'codes',
	'lines',
	'points',
	'steps',
	'rest'
];
const named = '{"named":[854,842,994,902]}';
const sent = vi.fn<(type: string) => void>();

beforeEach(() => {
	vi.resetModules();
	sent.mockClear();
	vi.stubGlobal('dispatchEvent', ({ type }: Event) => sent(type));
	vi.stubGlobal('navigator', { onLine: true });
});

afterEach(() => vi.unstubAllGlobals());

const load = async (pieces: Uint8Array<ArrayBuffer>[]) => {
	const body = new ReadableStream<Uint8Array<ArrayBuffer>>({
		start: (controller) => {
			for (const piece of pieces) controller.enqueue(piece);
			controller.close();
		}
	});
	vi.stubGlobal('fetch', () => Promise.resolve(new Response(body)));
	const { fetchStreets } = await import('./places');
	const told: NameFile[] = [];
	const file = await fetchStreets(
		() => {},
		(names) => told.push(names)
	);
	return { told, file };
};

const at = (found: number) => new TextEncoder().encode(text.slice(0, found)).length;

const whole = await (async () => {
	const { unpack } = await import('./streets');
	return unpack(JSON.parse(text));
})();

test('the file holds the names and lengths before the shapes', () => {
	expect(Object.keys(JSON.parse(text))).toEqual(parts);
});

test('the names arrive once, before the shapes, with the score of the whole file', async () => {
	const { told, file } = await load([bytes]);
	expect(file).toStrictEqual(whole);
	expect(told).toHaveLength(1);
	const [names = whole] = told;
	expect(whole.streets).toMatchObject(names.streets);
	expect(names.streets.some((street) => 'lines' in street)).toBe(false);
	const run = loadProgress(names, named);
	expect(run).toEqual(loadProgress(whole, named));
	expect(score(names, run)).toEqual(score(whole, run));
	for (const typed of ['דיזנגוף', 'dizengoff', 'בן יהודה', 'qq', 'ירושליים'])
		expect(guess(namer(names), run, typed)).toEqual(guess(matcher(whole), run, typed));
});

test.each([
	...parts.slice(0, 7).map((part) => [part, []] as const),
	...parts.slice(7).map((part) => [part, [2445]] as const)
])(
	'a file cut before its %s is no file, and keeps the names it already gave',
	async (part, counts) => {
		const cut = bytes.slice(0, at(text.indexOf(`"${part}":`)));
		const { told, file } = await load([cut]);
		expect(file).toBeUndefined();
		expect(sent.mock.calls).toEqual([['vite:preloadError']]);
		expect(told.map(({ streets }) => streets.length)).toEqual(counts);
	}
);

test('a file cut inside its last part is no file, and keeps the names', async () => {
	const { told, file } = await load([bytes.slice(0, -1)]);
	expect(file).toBeUndefined();
	expect(told).toHaveLength(1);
});

const end = at(text.indexOf(',"lines":'));
const insideLetter = at(text.indexOf('"he":"') + 6) + 1;

test.each([insideLetter, ...Array.from({ length: 12 }, (_, index) => end - 1 + index)])(
	'the names are found when the network splits the file at byte %i',
	async (cut) => {
		const { told, file } = await load([bytes.slice(0, cut), bytes.slice(cut)]);
		expect(told).toHaveLength(1);
		expect(file).toStrictEqual(whole);
	}
);

test.each(['src/lib/sample-streets.json', 'e2e/tel-baruch-streets.json', 'static/streets.json'])(
	'%s is read whole when it is laid out over several lines',
	async (path) => {
		const { unpack } = await import('./streets');
		const packed = JSON.parse(readFileSync(path, 'utf8'));
		const spread = new TextEncoder().encode(JSON.stringify(packed, null, '\t'));
		const { told, file } = await load([spread]);
		expect(file).toStrictEqual(unpack(packed));
		expect(told.map(({ streets }) => streets.length)).toEqual([packed.streetCount]);
		expect(sent).not.toHaveBeenCalled();
	}
);

test('damaged names are never given out', async () => {
	const damaged = text.replace('"codes":"', '"codes":"#');
	const { told, file } = await load([new TextEncoder().encode(damaged)]);
	expect([told, file]).toEqual([[], undefined]);
});

test('hard mode cannot judge before the shapes, and judges right once they are there', () => {
	const names = namer(whole);
	const hard = guess(matcher(whole), newProgress(true), 'דיזנגוף').progress;
	expect(() => guess(names, hard, 'פרישמן')).toThrow('No lines yet');
	expect(() => names.touch()).toThrow('No lines yet');
	const touching = withTouch(names, whole);
	for (const typed of ['פרישמן', 'אלנבי'])
		expect(guess(touching, hard, typed)).toEqual(guess(matcher(whole), hard, typed));
	expect(guess(touching, hard, 'פרישמן').added).toHaveLength(1);
	expect(guess(touching, hard, 'אלנבי').apart).toHaveLength(1);
});

test.each([
	['E', ['names', 'library', 'shapes'], ['names']],
	['F', ['names', 'library', 'shapes'], ['names']],
	['G', ['names', 'library', 'shapes'], ['names', 'library']],
	['H', ['names', 'library', 'shapes'], ['names', 'library']]
])('case %s asks for the map library at its own moment', async (which, all, first) => {
	vi.resetModules();
	vi.stubGlobal('workerCase', which);
	const rest = Promise.withResolvers<void>();
	const cut = at(text.indexOf('"points":'));
	const body = new ReadableStream<Uint8Array<ArrayBuffer>>({
		async start(controller) {
			controller.enqueue(bytes.slice(0, cut));
			await rest.promise;
			controller.enqueue(bytes.slice(cut));
			controller.close();
		}
	});
	vi.stubGlobal('fetch', () => Promise.resolve(new Response(body)));
	const { fetchStreets } = await import('./places');
	const order: string[] = [];
	const loading = fetchStreets(
		() => order.push('library'),
		() => order.push('names')
	).then(() => order.push('shapes'));
	await vi.waitFor(() => expect(order).toContain('names'));
	await new Promise((resolve) => {
		setTimeout(resolve, 50);
	});
	expect(order).toEqual(first);
	rest.resolve();
	await loading;
	expect(order).toEqual(all);
});
