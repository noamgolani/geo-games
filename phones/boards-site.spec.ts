import { expect, test } from 'vitest';
import { secretOf } from '../server/board-play.ts';
import { boardsSite } from './boards-site.ts';

const ask = async (
	site: ReturnType<typeof boardsSite>,
	request: Record<string, string | number[]>
) => (await site.answer('/api/boards', JSON.stringify(request))).json();

test('the title of the board of 50 holds two nicknames of 20 characters', async () => {
	const site = boardsSite();
	const board = (await site.boardOf49()).slice('#board=1'.length);
	const secret = secretOf(200);
	await ask(site, { action: 'join', secret, board, nickname: 'שירה', score: [0, 0, 0, 0] });
	const { list } = await ask(site, { action: 'list', secret });
	expect(list).toHaveLength(1);
	expect(list[0].members).toBe(50);
	expect(list[0].names.map((name: string) => name.length)).toEqual([20, 20]);
});

test('the site can give a made-up answer, and then real ones again', async () => {
	const site = boardsSite();
	const look = { action: 'look', board: 'A'.repeat(22) };
	site.instead.says = (action) => ({ action });
	expect(await ask(site, look)).toEqual({ action: 'look' });
	site.instead.says = undefined;
	expect(await ask(site, look)).toEqual({ boards: false, refused: 'gone' });
});
