import { afterEach, beforeEach, expect, test, vi } from 'vitest';

const later = <T>(time: number, value: T) =>
	new Promise<T>((resolve) => {
		setTimeout(resolve, time, value);
	});

beforeEach(() => {
	vi.resetModules();
	vi.useFakeTimers();
});

afterEach(() => {
	vi.useRealTimers();
});

test.each([
	['load', 300, 100, 300],
	['error', 300, 100, 300],
	['load', 100, 300, 300],
	['load', 3000, 100, 3000],
	['load', 9000, 100, 4100],
	['neither', 300, 100, 4100]
])(
	'the worker file has its %s at %i ms, the library is there at %i ms: the map starts at %i ms',
	async (event, file, library, at) => {
		const { withWorker, workerFileEnds } = await import('./map-library.ts');
		const start = Date.now();
		const link = new EventTarget();
		workerFileEnds(link);
		setTimeout(() => link.dispatchEvent(new Event(event)), file);
		const started = withWorker(later(library, 'Map')).then((map) => [map, Date.now() - start]);
		await vi.runAllTimersAsync();
		expect(await started).toEqual(['Map', at]);
	}
);

test('a library that fails ends the wait for the worker file', async () => {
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
	const { withWorker, workerFileEnds } = await import('./map-library.ts');
	const start = Date.now();
	const link = new EventTarget();
	workerFileEnds(link);
	setTimeout(() => link.dispatchEvent(new Event('load')), 1500);
	const started = withWorker(later(100, 'Map')).then(() => Date.now() - start);
	await vi.runAllTimersAsync();
	expect(await started).toBe(at);
});
