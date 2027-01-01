import { afterEach, expect, test, vi } from 'vitest';
import { keep } from './phone.ts';

const phoneAt = (...origins: (string | Error)[]) => {
	const phone = {
		address: 'https://rehov.app',
		saves: 0,
		run: <T>(save: () => T) => {
			const origin = origins[Math.min(phone.saves, origins.length - 1)];
			phone.saves += 1;
			if (origin instanceof Error) return Promise.reject(origin);
			vi.stubGlobal('location', { origin });
			return Promise.resolve(save());
		}
	};
	return phone;
};

const save = () => location.origin;

afterEach(() => vi.unstubAllGlobals());

test('a value is saved again until the page is at the right address, and then no more', async () => {
	const phone = phoneAt(new Error('no page'), 'http://localhost:4173', 'https://rehov.app');
	const log = vi.spyOn(console, 'log').mockReturnValue();
	await keep(phone, save);
	expect(phone.saves).toBe(3);
	expect(log.mock.calls.flat()).toEqual([
		'Saved at "Error: no page", not yet at "https://rehov.app"',
		'Saved at "http://localhost:4173", not yet at "https://rehov.app"'
	]);
	log.mockRestore();
});

test('a page that stays at another address stops the run and names both', async () => {
	await expect(keep(phoneAt('http://localhost:4173'), save, 0)).rejects.toThrow(
		'The page that saves is at "http://localhost:4173", not at "https://rehov.app"'
	);
});
