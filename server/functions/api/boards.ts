import { nicknameOf, plainName, removal, secretFormat } from '../../../src/lib/boards-rules.ts';
import { hashOf, type Moment } from '../../board-day.ts';
import {
	enter,
	erase,
	invitation,
	isStarter,
	leave,
	list,
	open,
	remove,
	type Score,
	send
} from '../../board-store.ts';
import { networkOf } from '../../network.ts';
import { bodyOf, fromOurPage } from '../../own-request.ts';
import type { Database } from './misses.ts';

type Asked = Partial<Record<'action' | 'secret' | 'board' | 'nickname', string>> & {
	score?: number[];
};

type Answer = Record<string, string | number | boolean | object> | undefined;

const mostBytes = 1024;

const boardFormat = /^[\w-]{21}[AQgw]$/u;

const gone = { refused: 'gone' };

const scoreIn = (sent: Asked['score']): Score | undefined => {
	if (!Array.isArray(sent) || sent.length !== 4) return;
	const [streets = -1, metres = -1, hardStreets = -1, hardMetres = -1] = sent;
	const score: Score = [streets, metres, hardStreets, hardMetres];
	return score.every((value) => Number.isSafeInteger(value) && value >= 0) ? score : undefined;
};

const entering = async (
	moment: Moment,
	player: string,
	address: string,
	{ nickname: typed = '', score: sent }: Asked,
	invited?: string
): Promise<Answer> => {
	const network = networkOf(address);
	const score = scoreIn(sent);
	if (network === undefined || !score) return;
	const nickname = nicknameOf(String(typed));
	if (nickname === undefined) return { refused: 'nickname' };
	const names = { nickname, plain: plainName(nickname) };
	const { board, verdict } = await enter(moment, player, network, names, score, invited);
	return verdict === 'in' ? { board } : { refused: verdict };
};

const sending = async (moment: Moment, player: string, sent: Asked['score']): Promise<Answer> => {
	const score = scoreIn(sent);
	if (!score) return;
	const saved = await send(moment, player, score);
	return saved === undefined ? gone : { saved };
};

const opening = async (moment: Moment, player: string, board: string): Promise<Answer> => {
	const members = await open(moment, player, board);
	if (members.length === 0) return gone;
	return removal ? { members, starter: await isStarter(moment, player, board) } : { members };
};

const removing = async (
	moment: Moment,
	player: string,
	board: string,
	{ nickname = '' }: Asked
): Promise<Answer> => {
	if (!removal) return;
	return (await remove(moment, player, board, plainName(String(nickname))))
		? { removed: true }
		: gone;
};

const answerTo = async (moment: Moment, address: string, asked: Asked): Promise<Answer> => {
	const board = boardFormat.test(String(asked.board)) ? String(asked.board) : '';
	if (asked.action === 'look') {
		const members = await invitation(moment, board);
		return members === 0 ? gone : { members };
	}
	const secret = String(asked.secret);
	if (!secretFormat.test(secret)) return;
	const player = await hashOf(secret);
	switch (asked.action) {
		case 'start':
			return entering(moment, player, address, asked);
		case 'join':
			return board === '' ? gone : entering(moment, player, address, asked, board);
		case 'list':
			return { list: await list(moment, player) };
		case 'open':
			return opening(moment, player, board);
		case 'score':
			return sending(moment, player, asked.score);
		case 'leave': {
			const left = await leave(moment, player, board);
			return left === undefined ? gone : { left };
		}
		case 'erase':
			return { left: await erase(moment, player) };
		case 'remove':
			return removing(moment, player, board, asked);
	}
};

const askedIn = async (request: Request): Promise<Asked> =>
	JSON.parse(await bodyOf(request, mostBytes));

export const onRequest = async ({
	request,
	env
}: {
	request: Request;
	env: { BOARDS?: Database };
}): Promise<Response> => {
	let answer: Answer;
	try {
		if (env.BOARDS && fromOurPage(request))
			answer = await answerTo(
				{ database: env.BOARDS, now: Date.now() },
				request.headers.get('CF-Connecting-IP') ?? '',
				await askedIn(request)
			);
	} catch {}
	const boards = answer !== undefined && !('refused' in answer);
	return Response.json(
		{ boards, ...answer },
		{
			status: boards ? 200 : 403,
			headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }
		}
	);
};
