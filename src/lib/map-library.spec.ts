import { afterEach, beforeEach, expect, test, vi } from 'vitest';

const later = <T>(time: number, value: T) =>
	new Promise<T>((resolve) => {
		setTimeout(resolve, time, value);
	});

const page = (tag: { relList: { supports: (type: string) => boolean } } | null) => {
	const querySelector = vi.fn<(selector: string) => typeof tag>(() => tag);
	vi.stubGlobal('document', { querySelector });
	return querySelector;
};

const preloading = { relList: { supports: (type: string) => type === 'preload' } };

beforeEach(() => {
	vi.resetModules();
	vi.useFakeTimers();
});

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

test.each([
	[300, 100, 300],
	[100, 300, 300],
	[3000, 100, 3000],
	[9000, 100, 4100]
])(
	'the worker file ends at %i ms and the library is there at %i ms: the map starts at %i ms',
	async (file, library, at) => {
		const asked = page(preloading);
		const { withWorker, workerFileEnded, workerUrl } = await import('./map-library.ts');
		const start = Date.now();
		setTimeout(workerFileEnded, file);
		const started = withWorker(later(library, 'Map')).then((map) => [map, Date.now() - start]);
		await vi.runAllTimersAsync();
		expect(await started).toEqual(['Map', at]);
		expect(asked).toHaveBeenCalledExactlyOnceWith(`link[href="${workerUrl}"]`);
	}
);

test.each([
	['the page has no tag for the worker file', null],
	['the browser has no early downloads', { relList: { supports: () => false } }]
])('the map does not wait when %s', async (_, tag) => {
	page(tag);
	const { withWorker } = await import('./map-library.ts');
	const start = Date.now();
	const started = withWorker(later(100, 'Map')).then(() => Date.now() - start);
	await vi.runAllTimersAsync();
	expect(await started).toBe(100);
});

test('a map that opens again does not wait for a download that has ended', async () => {
	page(preloading);
	const { withWorker, workerFileEnded } = await import('./map-library.ts');
	workerFileEnded();
	await withWorker(Promise.resolve('Map'));
	const start = Date.now();
	const again = withWorker(Promise.resolve('Map')).then(() => Date.now() - start);
	await vi.runAllTimersAsync();
	expect(await again).toBe(0);
});

test('a library that fails ends the wait for the worker file', async () => {
	page(preloading);
	const { withWorker } = await import('./map-library.ts');
	await expect(withWorker(Promise.reject(new Error('no library')))).rejects.toThrow('no library');
});

test.each([
	['E', 100],
	['F', 1500],
	['G', 1500],
	['H', 1500]
])('case %s: the map starts at %i ms', async (which, at) => {
	vi.stubGlobal('workerCase', which);
	page(preloading);
	const { withWorker, workerFileEnded } = await import('./map-library.ts');
	const start = Date.now();
	setTimeout(workerFileEnded, 1500);
	const started = withWorker(later(100, 'Map')).then(() => Date.now() - start);
	await vi.runAllTimersAsync();
	expect(await started).toBe(at);
});
