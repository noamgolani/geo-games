import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { enter, myBoards } from './boards-client.ts';
import { secretFormat } from './boards-rules.ts';
import { matcher } from './engine.ts';
import { linkOf, runIn } from './run-link.ts';
import sample from './sample-streets.json';
import { unpack } from './streets.ts';

const key = 'boards-secret';
const kept = 'A'.repeat(43);

const storage = (put: (saved: Map<string, string>, name: string, value: string) => void) => {
	const saved = new Map<string, string>();
	vi.stubGlobal('localStorage', {
		getItem: (name: string) => saved.get(name) ?? null,
		setItem: (name: string, value: string) => put(saved, name, value)
	});
	return saved;
};

const working = () =>
	storage((saved, name, value) => {
		saved.set(name, value);
	});

const serverSays = (answer: () => Response) => {
	const asked = vi.fn<typeof fetch>(() => Promise.resolve(answer()));
	vi.stubGlobal('fetch', asked);
	return asked;
};

const bodies = (asked: ReturnType<typeof serverSays>) =>
	asked.mock.calls.map(([address, options]) => [address, JSON.parse(String(options?.body))]);

beforeEach(() => {
	vi.stubGlobal('navigator', { onLine: true });
});

afterEach(() => {
	vi.unstubAllGlobals();
});

test('a player who never used boards has none, without a secret or a request', async () => {
	const saved = working();
	const asked = serverSays(() => Response.json({ boards: true, list: [] }));
	expect(await myBoards()).toEqual([]);
	expect(asked).not.toHaveBeenCalled();
	expect(saved.size).toBe(0);
});

test('entering a board makes a secret of 256 bits and saves it before the first request', async () => {
	const saved = working();
	const before: (string | undefined)[] = [];
	const asked = serverSays(() => {
		before.push(saved.get(key));
		return Response.json({ boards: true, board: 'b' });
	});
	expect(await enter({ action: 'start', nickname: 'Dana' })).toEqual({ boards: true, board: 'b' });
	const secret = saved.get(key);
	expect(secret).toMatch(secretFormat);
	expect(before).toEqual([secret]);
	expect(bodies(asked)).toEqual([['/api/boards', { action: 'start', nickname: 'Dana', secret }]]);
	const other = working();
	await enter({ action: 'start' });
	expect(other.get(key)).not.toBe(secret);
});

test('when the secret does not read back the same, nothing is sent', async () => {
	const asked = serverSays(() => Response.json({ boards: true }));
	storage(() => {
		throw new Error('full');
	});
	expect(await enter({ action: 'start' })).toEqual({ failed: 'storage' });
	storage((saved, name, value) => {
		saved.set(name, value.slice(1));
	});
	expect(await enter({ action: 'start' })).toEqual({ failed: 'storage' });
	vi.stubGlobal('localStorage', null);
	expect(await enter({ action: 'start' })).toEqual({ failed: 'storage' });
	expect(await myBoards()).toEqual([]);
	expect(asked).not.toHaveBeenCalled();
});

test('a first request that fails keeps the secret, so a retry is the same player', async () => {
	const saved = working();
	serverSays(() => new Response('', { status: 500 }));
	expect(await enter({ action: 'start' })).toEqual({ failed: 'unreachable' });
	const secret = saved.get(key);
	expect(secret).toMatch(secretFormat);
	const asked = serverSays(() => Response.json({ boards: true }));
	await enter({ action: 'start' });
	expect(bodies(asked)).toEqual([['/api/boards', { action: 'start', secret }]]);
});

test('the list comes from the server, asked with the saved secret', async () => {
	working().set(key, kept);
	const list = [{ board: 'b', members: 3, names: ['Dana', 'Yossi'] }];
	const asked = serverSays(() => Response.json({ boards: true, list }));
	expect(await myBoards()).toEqual(list);
	expect(bodies(asked)).toEqual([['/api/boards', { action: 'list', secret: kept }]]);
});

test.each([
	['a web page with status 200', () => new Response('<!doctype html><p>Hello')],
	['an empty answer', () => new Response('')],
	['null', () => Response.json(null)],
	['other JSON', () => Response.json({ list: [] })],
	['a marker that is not a boolean', () => Response.json({ boards: 'true', list: [] })],
	['a refusal without a reason', () => Response.json({ boards: false }, { status: 403 })],
	['no list', () => Response.json({ boards: true })],
	['a list of another kind', () => Response.json({ boards: true, list: {} })],
	['a server error', () => new Response('', { status: 503 })],
	[
		'a dropped connection',
		() => {
			throw new TypeError('Failed to fetch');
		}
	]
])('%s is a failure, never an empty list', async (_, answer) => {
	working().set(key, kept);
	serverSays(answer);
	expect(await myBoards()).toBe('unreachable');
});

test('a refusal with a reason reaches the screen, and a rate block asks to wait', async () => {
	working().set(key, kept);
	serverSays(() => Response.json({ boards: false, refused: 'taken' }, { status: 403 }));
	expect(await enter({ action: 'join' })).toEqual({ boards: false, refused: 'taken' });
	serverSays(() => new Response('<html>', { status: 429 }));
	expect(await myBoards()).toBe('busy');
});

test('offline, nothing is sent', async () => {
	working().set(key, kept);
	vi.stubGlobal('navigator', { onLine: false });
	const asked = serverSays(() => Response.json({ boards: true, list: [] }));
	expect(await myBoards()).toBe('offline');
	expect(asked).not.toHaveBeenCalled();
});

test('a run link carries neither the secret nor a board', () => {
	working().set(key, kept);
	const file = unpack(sample);
	const named = file.streets.slice(0, 3).map(({ code }) => code);
	const run = { named, beaches: [], hard: false };
	const link = linkOf(matcher(file), run);
	expect(link).toMatch(/^#run=1[\w-]{1,20}$/u);
	expect(link).not.toContain('board');
	expect(runIn(matcher(file), String(link))).toEqual({ run });
});
