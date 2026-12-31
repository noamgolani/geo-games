import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { boardTables, post, secretOf, start } from '../../server/board-play.ts';
import { progressKey, saveProgress, unpack } from './engine.ts';
import { keepScore } from './moving.svelte.ts';
import sample from './sample-streets.json';

const file = unpack(sample);
const codes = file.streets.map(({ code }) => code);
const minute = 60_000;

const scoreOf = (streets: number) => [
	streets,
	Math.round(file.streets.slice(0, streets).reduce((sum, { km }) => sum + km, 0) * 1000)
];

const browser = () => {
	const saved = new Map<string, string>();
	const document = Object.assign(new EventTarget(), { visibilityState: 'visible' });
	vi.stubGlobal('document', document);
	vi.stubGlobal('navigator', { onLine: true });
	vi.stubGlobal('localStorage', {
		getItem: (name: string) => saved.get(name) ?? null,
		setItem: (name: string, value: string) => saved.set(name, value),
		removeItem: (name: string) => saved.delete(name)
	});
	const turnTo = async (visibilityState: string) => {
		document.visibilityState = visibilityState;
		document.dispatchEvent(new Event('visibilitychange'));
		await vi.advanceTimersByTimeAsync(0);
	};
	return {
		saved,
		name: (streets: number, hard = false) =>
			saved.set(
				progressKey(hard),
				saveProgress({ named: codes.slice(0, streets), beaches: [], hard })
			),
		hide: () => turnTo('hidden'),
		comeBack: () => turnTo('visible')
	};
};

const member = () => {
	const page = browser();
	page.saved.set('boards-secret', secretOf(1)).set('boards-sent', '');
	return page;
};

const serverSays = (answer: () => Response | Promise<Response>) => {
	const asked = vi.fn<typeof fetch>(() => Promise.resolve(answer()));
	vi.stubGlobal('fetch', asked);
	return asked;
};

const confirming = () => serverSays(() => Response.json({ boards: true, saved: true }));

const scores = (asked: ReturnType<typeof serverSays>) =>
	asked.mock.calls.map(([, options]) => JSON.parse(String(options?.body)).score);

const closeGame = (away = 0) => {
	const then = Date.now() + away;
	vi.clearAllTimers();
	vi.setSystemTime(then);
};

const failing = () => Promise.reject(new TypeError('Failed to fetch'));

const openGame = async () => {
	closeGame();
	vi.resetModules();
	const { keepSending } = await import('./boards-score.ts');
	keepSending(file);
	await vi.advanceTimersByTimeAsync(0);
};

beforeEach(() => {
	vi.useFakeTimers({ now: start, toFake: ['Date', 'setInterval', 'clearInterval'] });
});

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

test.each([
	['never used boards', []],
	['made a secret but is in no board', [['boards-secret', secretOf(1)]]],
	['has no secret', [['boards-sent', '']]]
] as const)('a player who %s sends nothing', async (_, kept) => {
	const page = browser();
	for (const [name, value] of kept) page.saved.set(name, value);
	const asked = confirming();
	await openGame();
	page.name(2);
	await vi.advanceTimersByTimeAsync(5 * minute);
	await page.hide();
	await page.comeBack();
	expect(asked).not.toHaveBeenCalled();
});

test('the board file loads only for a player who is in a board, and a failed load is silent', async () => {
	const keepSending = vi.fn<(streets: Pick<typeof file, 'streets'>) => void>();
	const load = vi.fn<() => Promise<{ keepSending: typeof keepSending }>>(() =>
		Promise.resolve({ keepSending })
	);
	const page = browser();
	const asked = confirming();
	await keepScore(file, load);
	page.saved.set('boards-secret', secretOf(1));
	await keepScore(file, load);
	expect(load).not.toHaveBeenCalled();
	page.saved.set('boards-sent', '');
	await keepScore(file, load);
	expect(keepSending.mock.calls).toEqual([[file]]);
	await expect(keepScore(file, failing)).resolves.toBeUndefined();
	expect(asked).not.toHaveBeenCalled();
});

test('a send holds the secret and the four numbers of the saved runs, and nothing else', async () => {
	const page = member();
	page.name(3);
	page.name(1, true);
	const asked = confirming();
	await openGame();
	expect(asked.mock.calls.map(([address]) => address)).toEqual(['/api/boards']);
	expect(JSON.parse(String(asked.mock.calls[0]?.[1]?.body))).toEqual({
		action: 'score',
		secret: secretOf(1),
		score: [...scoreOf(3), ...scoreOf(1)]
	});
});

test('while playing, a changed score goes out once in two minutes and once when the page is hidden', async () => {
	const page = member();
	const asked = confirming();
	await openGame();
	expect(scores(asked)).toEqual([[0, 0, 0, 0]]);
	page.name(1);
	await vi.advanceTimersByTimeAsync(minute);
	page.name(2);
	await vi.advanceTimersByTimeAsync(minute - 1);
	expect(asked).toHaveBeenCalledOnce();
	await vi.advanceTimersByTimeAsync(1);
	expect(scores(asked).slice(1)).toEqual([[...scoreOf(2), 0, 0]]);
	await vi.advanceTimersByTimeAsync(10 * minute);
	await page.hide();
	await page.comeBack();
	expect(asked).toHaveBeenCalledTimes(2);
	page.name(3);
	await page.hide();
	await page.comeBack();
	expect(scores(asked).slice(2)).toEqual([[...scoreOf(3), 0, 0]]);
});

test('a hidden page sends once, and not again every two minutes', async () => {
	const page = member();
	page.name(1);
	const asked = serverSays(() => Response.json({ boards: true, saved: false }));
	await openGame();
	page.name(2);
	await page.hide();
	expect(asked).toHaveBeenCalledTimes(2);
	await vi.advanceTimersByTimeAsync(10 * minute);
	expect(asked).toHaveBeenCalledTimes(2);
	await page.comeBack();
	expect(asked).toHaveBeenCalledTimes(3);
});

test('starting over and playing in hard mode reach the board with the next send', async () => {
	const page = member();
	page.name(3);
	const asked = confirming();
	await openGame();
	page.name(0);
	page.name(2, true);
	await vi.advanceTimersByTimeAsync(2 * minute);
	expect(scores(asked)).toEqual([
		[...scoreOf(3), 0, 0],
		[0, 0, ...scoreOf(2)]
	]);
});

test.each([
	['a dropped connection', failing],
	['a web page with status 200', () => new Response('<!doctype html>')],
	['a rate block', () => new Response('', { status: 429 })],
	['a skipped send', () => Response.json({ boards: true, saved: false })],
	['an unclear answer', () => Response.json({ boards: true })],
	['no answer', () => new Promise<Response>(() => {})]
])('after %s the score goes out again at the next chance, not at once', async (_, answer) => {
	const page = member();
	page.name(1);
	const asked = serverSays(answer);
	await openGame();
	await page.hide();
	await page.comeBack();
	expect(asked).toHaveBeenCalledOnce();
	expect(page.saved.get('boards-sent')).toBe('');
	await vi.advanceTimersByTimeAsync(2 * minute);
	expect(asked).toHaveBeenCalledTimes(2);
	await vi.advanceTimersByTimeAsync(minute + 45_000);
	await page.comeBack();
	expect(asked).toHaveBeenCalledTimes(3);
	const later = confirming();
	await openGame();
	expect(scores(later)).toEqual([[...scoreOf(1), 0, 0]]);
	expect(page.saved.get('boards-sent')).toBe(`${scoreOf(1)},0,0`);
});

test('offline nothing is sent, and the score goes out later', async () => {
	const page = member();
	page.name(1);
	const asked = confirming();
	vi.stubGlobal('navigator', { onLine: false });
	await openGame();
	expect(asked).not.toHaveBeenCalled();
	vi.stubGlobal('navigator', { onLine: true });
	await vi.advanceTimersByTimeAsync(2 * minute);
	expect(scores(asked)).toEqual([[...scoreOf(1), 0, 0]]);
});

test('when the server knows no board of this player, sending stops', async () => {
	const page = member();
	const asked = serverSays(() =>
		Response.json({ boards: false, refused: 'gone' }, { status: 403 })
	);
	await openGame();
	expect(page.saved.has('boards-sent')).toBe(false);
	page.name(1);
	await vi.advanceTimersByTimeAsync(5 * minute);
	expect(asked).toHaveBeenCalledOnce();
});

test('a score skipped because it came too soon is on the board after the game opens again', async () => {
	const { ask, reply } = boardTables();
	const { board } = await ask(1, 'start', { score: [0, 0, 0, 0] });
	const onBoard = async () => (await ask(1, 'open', { board })).members[0].score;
	const answers: object[] = [];
	const page = member();
	vi.stubGlobal('fetch', async (_: string, { body }: { body: string }) => {
		const answer = await reply(post(body));
		answers.push(answer);
		return Response.json(answer);
	});
	page.name(1);
	await vi.advanceTimersByTimeAsync(5 * minute);
	await openGame();
	await vi.waitFor(() => expect(page.saved.get('boards-sent')).toBe(`${scoreOf(1)},0,0`));
	await vi.advanceTimersByTimeAsync(minute);
	page.name(2);
	await page.hide();
	await vi.waitFor(() => expect(answers).toHaveLength(2));
	expect(answers).toEqual([
		{ boards: true, saved: true },
		{ boards: true, saved: false }
	]);
	expect(await onBoard()).toEqual([...scoreOf(1), 0, 0]);
	closeGame(60 * minute);
	await openGame();
	await vi.waitFor(() => expect(page.saved.get('boards-sent')).toBe(`${scoreOf(2)},0,0`));
	expect(await onBoard()).toEqual([...scoreOf(2), 0, 0]);
});
