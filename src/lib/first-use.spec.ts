import { expect, test, vi } from 'vitest';
import { firstUse } from './first-use.svelte';

test('two uses at once load once, and later uses get the same thing', async () => {
	const load = vi.fn<() => Promise<object>>(() => Promise.resolve({}));
	const failed = vi.fn<() => void>();
	const part = firstUse(load, failed);
	expect(part.ready).toBeUndefined();
	expect(load).not.toHaveBeenCalled();
	const [one, two] = await Promise.all([part.use(), part.use()]);
	expect(one).toBeDefined();
	expect([two, await part.use(), part.ready]).toEqual([one, one, one]);
	expect(load).toHaveBeenCalledOnce();
	expect(failed).not.toHaveBeenCalled();
});

test('a failed load is told once, is not remembered, and the next use tries again', async () => {
	const load = vi
		.fn<() => Promise<string>>()
		.mockRejectedValueOnce(new TypeError('Failed to fetch'))
		.mockResolvedValue('loaded');
	const failed = vi.fn<() => void>();
	const part = firstUse(load, failed);
	expect(await Promise.all([part.use(), part.use()])).toEqual([undefined, undefined]);
	expect(failed).toHaveBeenCalledOnce();
	expect(part.ready).toBeUndefined();
	expect(await part.use()).toBe('loaded');
	expect(part.ready).toBe('loaded');
	expect(failed).toHaveBeenCalledOnce();
});
