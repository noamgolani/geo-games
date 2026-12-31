import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { enter, linkTo, visit } from './boards-client.ts';
import { secretFormat } from './boards-rules.ts';
import { matcher } from './engine.ts';
import { linkOf, runIn } from './run-link.ts';
import sample from './sample-streets.json';
import { unpack } from './streets.ts';

const key = 'boards-secret';
const kept = 'A'.repeat(43);
const board = 'B'.repeat(21) + 'A';
const start = { action: 'start', nickname: 'Dana', score: [1, 200, 0, 0] } as const;
const mine = () => visit('#board');

const storage = (put: (saved: Map<string, string>, name: string, value: string) => void) => {
	const saved = new Map<string, string>();
	vi.stubGlobal('localStorage', {
		getItem: (name: string) => saved.get(name) ?? null,
		setItem: (name: string, value: string) => put(saved, name, value),
		removeItem: (name: string) => saved.delete(name)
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

const goneAnswer = () => Response.json({ boards: false, refused: 'gone' }, { status: 403 });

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
	expect(await mine()).toEqual({ view: 'list', boards: [] });
	expect(asked).not.toHaveBeenCalled();
	expect(saved.size).toBe(0);
});

test('entering a board makes a secret of 256 bits and saves it before the first request', async () => {
	const saved = working();
	const before: (string | undefined)[] = [];
	const asked = serverSays(() => {
		before.push(saved.get(key));
		return Response.json({ boards: true, board });
	});
	expect(await enter(start)).toEqual({ board });
	const secret = saved.get(key);
	expect(secret).toMatch(secretFormat);
	expect(before).toEqual([secret]);
	expect(bodies(asked)).toEqual([['/api/boards', { ...start, secret }]]);
	const other = working();
	await enter(start);
	expect(other.get(key)).not.toBe(secret);
});

test('when the secret does not read back the same, nothing is sent', async () => {
	const asked = serverSays(() => Response.json({ boards: true }));
	storage(() => {
		throw new Error('full');
	});
	expect(await enter(start)).toEqual({ problem: 'storage' });
	storage((saved, name, value) => {
		saved.set(name, value.slice(1));
	});
	expect(await enter(start)).toEqual({ problem: 'storage' });
	vi.stubGlobal('localStorage', null);
	expect(await enter(start)).toEqual({ problem: 'storage' });
	expect(asked).not.toHaveBeenCalled();
});

test('a first request that fails keeps the secret, so a retry is the same player', async () => {
	const saved = working();
	serverSays(() => new Response('', { status: 500 }));
	expect(await enter(start)).toEqual({ problem: 'unreachable' });
	const secret = saved.get(key);
	expect(secret).toMatch(secretFormat);
	const asked = serverSays(() => Response.json({ boards: true }));
	await enter(start);
	expect(bodies(asked)).toEqual([['/api/boards', { ...start, secret }]]);
});

test('the list comes from the server, asked with the saved secret', async () => {
	working().set(key, kept);
	const list = [{ board, members: 3, names: ['Dana', 'Yossi'] }];
	const asked = serverSays(() => Response.json({ boards: true, list }));
	expect(await mine()).toEqual({ view: 'list', boards: list });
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
	expect(await mine()).toEqual({ view: 'unreachable' });
});

test('a refusal with a reason reaches the screen, and a rate block asks to wait', async () => {
	working().set(key, kept);
	serverSays(() => Response.json({ boards: false, refused: 'taken' }, { status: 403 }));
	expect(await enter({ ...start, action: 'join', board })).toEqual({ problem: 'taken' });
	serverSays(() => new Response('<html>', { status: 429 }));
	expect(await mine()).toEqual({ view: 'busy' });
});

test('offline, nothing is sent', async () => {
	working().set(key, kept);
	vi.stubGlobal('navigator', { onLine: false });
	const asked = serverSays(() => Response.json({ boards: true, list: [] }));
	expect(await mine()).toEqual({ view: 'offline' });
	expect(asked).not.toHaveBeenCalled();
});

test('a nickname the rules refuse is stopped on the device, with no secret and no request', async () => {
	const saved = working();
	const asked = serverSays(() => Response.json({ boards: true, board }));
	expect(await enter({ ...start, nickname: '12345' })).toEqual({ problem: 'nickname' });
	expect(asked).not.toHaveBeenCalled();
	expect(saved.size).toBe(0);
});

test('entering a board, or finding one in the list, marks the device as a member until none is left', async () => {
	const saved = working();
	serverSays(() => Response.json({ boards: false, refused: 'full' }, { status: 403 }));
	await enter(start);
	expect(saved.has('boards-sent')).toBe(false);
	serverSays(() => Response.json({ boards: true, board }));
	await enter(start);
	expect(saved.get('boards-sent')).toBe('');
	saved.set('boards-sent', '1,200,0,0');
	const list = [{ board, members: 1, names: [] }];
	serverSays(() => Response.json({ boards: true, list }));
	await mine();
	expect(saved.get('boards-sent')).toBe('1,200,0,0');
	saved.delete('boards-sent');
	await mine();
	expect(saved.get('boards-sent')).toBe('');
	serverSays(() => Response.json({ boards: true, list: [] }));
	await mine();
	expect(saved.has('boards-sent')).toBe(false);
});

test('an answer without a readable board is not taken for success', async () => {
	working();
	serverSays(() => Response.json({ boards: true, board: 'b' }));
	expect(await enter(start)).toEqual({ problem: 'unreachable' });
});

test.each([
	['#board=1', 'cut'],
	['#board=', 'cut'],
	[linkTo(board).slice(0, -1), 'cut'],
	[`${linkTo(board)}A`, 'cut'],
	[linkTo('B'.repeat(22)), 'cut'],
	['#board=1<img src=x onerror=alert(1)>', 'cut'],
	[`#board=2${board}`, 'version']
])('the link %s gives a line without a request', async (link, view) => {
	working().set(key, kept);
	const asked = serverSays(() => Response.json({ boards: true, list: [] }));
	expect(await visit(link)).toEqual({ view });
	expect(asked).not.toHaveBeenCalled();
});

test('a link asks only for the number of members when the device has no secret', async () => {
	const saved = working();
	const asked = serverSays(() => Response.json({ boards: true, members: 5 }));
	expect(await visit(linkTo(board))).toEqual({ view: 'join', members: 5 });
	expect(bodies(asked)).toEqual([['/api/boards', { action: 'look', board }]]);
	expect(saved.size).toBe(0);
});

test('a link to a board the device is in opens the board, with no question about joining', async () => {
	const saved = working();
	saved.set(key, kept);
	const members = [{ nickname: 'Dana', own: true, day: '2027-01-10', score: [1, 200, 0, 0] }];
	const asked = serverSays(() => Response.json({ boards: true, members }));
	expect(await visit(linkTo(board))).toEqual({ view: 'board', members, starter: false });
	expect(bodies(asked)).toEqual([['/api/boards', { action: 'open', secret: kept, board }]]);
	expect(saved.get('boards-sent')).toBe('');
});

test('a board the device is not in asks about joining, unless it was one of its own', async () => {
	working().set(key, kept);
	const asked = serverSays(goneAnswer);
	asked.mockImplementationOnce(() => Promise.resolve(goneAnswer()));
	asked.mockImplementationOnce(() => Promise.resolve(Response.json({ boards: true, members: 5 })));
	expect(await visit(linkTo(board))).toEqual({ view: 'join', members: 5 });
	expect(asked).toHaveBeenCalledTimes(2);
	expect(await visit(linkTo(board), true)).toEqual({ view: 'gone' });
	expect(asked).toHaveBeenCalledTimes(3);
});

test.each([
	['no members', () => Response.json({ boards: true, members: [] })],
	['a number of members', () => Response.json({ boards: true, members: 5 })],
	['a web page', () => new Response('<!doctype html>')]
])('%s is never shown as a board', async (_, answer) => {
	working().set(key, kept);
	serverSays(answer);
	expect(await visit(linkTo(board), true)).toEqual({ view: 'unreachable' });
});

test.each([
	['full', { boards: true, members: 50 }],
	['gone', { boards: false, refused: 'gone' }],
	['unreachable', { boards: true }],
	['unreachable', { boards: true, members: 0 }]
])('a link shows %s for %j', async (view, answer) => {
	working();
	serverSays(() => Response.json(answer));
	expect(await visit(linkTo(board))).toEqual({ view });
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
