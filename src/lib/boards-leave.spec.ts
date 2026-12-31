import { setImmediate } from 'node:timers/promises';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { enter, erase, leave, sendScore } from './boards-client.ts';

const key = 'boards-secret';
const kept = 'A'.repeat(43);
const board = 'B'.repeat(21) + 'A';

const serverSays = (answer: () => Response) => {
	const asked = vi.fn<typeof fetch>(() => Promise.resolve(answer()));
	vi.stubGlobal('fetch', asked);
	return asked;
};

const serverWaits = (answer: { boards: true; saved?: boolean; board?: string; left?: number }) => {
	const waiting: (() => void)[] = [];
	vi.stubGlobal(
		'fetch',
		() =>
			new Promise((done) => {
				waiting.push(() => done(Response.json(answer)));
			})
	);
	return () => {
		for (const done of waiting) done();
	};
};

beforeEach(() => {
	vi.stubGlobal('navigator', { onLine: true });
});

afterEach(() => {
	vi.unstubAllGlobals();
});

const quits = [
	['leaving', () => leave(board), { action: 'leave', secret: kept, board }],
	['deleting my data', erase, { action: 'erase', secret: kept }]
] as const;

const memberOf = () => {
	const saved = new Map<string, string>();
	vi.stubGlobal('localStorage', {
		getItem: (name: string) => saved.get(name) ?? null,
		setItem: (name: string, value: string) => saved.set(name, value),
		removeItem: (name: string) => saved.delete(name)
	});
	return saved.set(key, kept).set('boards-sent', '1,200,0,0').set('game', 'kept');
};

test.each(quits)(
	'%s removes the secret and the last score only when the server says no board is left',
	async (_, quit, body) => {
		const saved = memberOf();
		const asked = serverSays(() => Response.json({ boards: true, left: 1 }));
		expect(await quit()).toBeUndefined();
		expect(asked.mock.calls.map(([, options]) => JSON.parse(String(options?.body)))).toEqual([
			body
		]);
		expect([...saved.keys()]).toEqual([key, 'boards-sent', 'game']);
		serverSays(() => Response.json({ boards: true, left: 0 }));
		expect(await quit()).toBeUndefined();
		expect([...saved]).toEqual([['game', 'kept']]);
	}
);

test.each(quits)(
	'%s changes nothing after a failed or unclear answer, and says so',
	async (_, quit) => {
		const saved = memberOf();
		const before = [...saved];
		serverSays(() => Response.json({ boards: true }));
		expect(await quit()).toBe('unreachable');
		serverSays(() => Response.json({ boards: true, left: '0' }));
		expect(await quit()).toBe('unreachable');
		serverSays(() => new Response('<!doctype html>'));
		expect(await quit()).toBe('unreachable');
		serverSays(() => new Response('', { status: 429 }));
		expect(await quit()).toBe('busy');
		vi.stubGlobal('navigator', { onLine: false });
		expect(await quit()).toBe('offline');
		expect([...saved]).toEqual(before);
	}
);

test('leaving a board the server no longer knows is done, and keeps the secret', async () => {
	const saved = memberOf();
	serverSays(() => Response.json({ boards: false, refused: 'gone' }, { status: 403 }));
	expect(await leave(board)).toBeUndefined();
	expect(saved.get(key)).toBe(kept);
});

test('a score confirmed after the data was deleted leaves nothing in the browser', async () => {
	const saved = memberOf();
	const answer = serverWaits({ boards: true, saved: true });
	const sent = sendScore([2, 300, 0, 0]);
	serverSays(() => Response.json({ boards: true, left: 0 }));
	await erase();
	answer();
	await sent;
	expect([...saved]).toEqual([['game', 'kept']]);
});

const dana = { action: 'join', board, nickname: 'Dana', score: [1, 200, 0, 0] } as const;

test.each(quits)(
	'%s waits for every start and join on its way, so the server cannot add the player after it',
	async (_, quit, body) => {
		const saved = memberOf();
		const slowest = serverWaits({ boards: true, board });
		const first = enter(dana);
		const second = serverWaits({ boards: true, board });
		const other = enter(dana);
		const asked = serverSays(() => Response.json({ boards: true, left: 0 }));
		const quitting = quit();
		second();
		await other;
		await setImmediate();
		expect(asked).not.toHaveBeenCalled();
		slowest();
		await first;
		expect(await quitting).toBeUndefined();
		expect(asked.mock.calls.map(([, options]) => JSON.parse(String(options?.body)))).toEqual([
			body
		]);
		expect([...saved]).toEqual([['game', 'kept']]);
	}
);

test.each(quits)('%s still works after a start or join that failed', async (_, quit) => {
	const saved = memberOf();
	serverSays(() => new Response('', { status: 500 }));
	expect(await enter(dana)).toEqual({ problem: 'unreachable' });
	serverSays(() => Response.json({ boards: true, left: 0 }));
	expect(await quit()).toBeUndefined();
	expect([...saved]).toEqual([['game', 'kept']]);
});

test.each(quits)(
	'a board entered after %s was sent keeps the secret, so the player can still delete',
	async (_, quit) => {
		const saved = memberOf();
		const left = serverWaits({ boards: true, left: 0 });
		const quitting = quit();
		await setImmediate();
		const answer = serverWaits({ boards: true, board });
		const entered = enter(dana);
		left();
		await quitting;
		expect(saved.has(key)).toBe(false);
		answer();
		expect(await entered).toEqual({ board });
		expect(Object.fromEntries(saved)).toEqual({ game: 'kept', [key]: kept, 'boards-sent': '' });
	}
);
