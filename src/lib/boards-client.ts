import { nicknameOf, randomText, secretFormat } from './boards-rules.ts';
import { remember } from './language.svelte.ts';
import { readSaved } from './saved.ts';

export type Listed = { board: string; members: number; names: string[] };

export type Failure = 'storage' | 'offline' | 'busy' | 'unreachable';

export type Refusal =
	'gone' | 'nickname' | 'taken' | 'full' | 'boards' | 'member' | 'day' | 'network' | 'again';

type Answer = {
	boards?: boolean;
	refused?: Refusal;
	list?: Listed[];
	members?: number;
	saved?: boolean;
	board?: string;
	failed?: Failure;
};

type Entry = {
	action: 'start' | 'join';
	board?: string;
	nickname: string;
	score: readonly number[];
};

type Request = Partial<Omit<Entry, 'action'>> & { action: string; secret?: string };

export type Visit =
	| { view: 'list'; boards: Listed[] }
	| { view: 'join'; board: string; members: number }
	| { view: 'full' | 'gone' | 'cut' | 'version' | Failure };

export const linkTo = (board: string) => `#board=1${board}`;

const linkFormat = /^#board=1(?<board>[\w-]{21}[AQgw])$/u;

const mostMembers = 50;

const secretKey = 'boards-secret';

const sentKey = 'boards-sent';

const longestWait = 10_000;

const savedSecret = (): string | undefined => {
	try {
		const kept = localStorage.getItem(secretKey) ?? '';
		return secretFormat.test(kept) ? kept : undefined;
	} catch {
		return undefined;
	}
};

const newSecret = (): string | undefined => {
	const made = randomText(32);
	try {
		localStorage.setItem(secretKey, made);
	} catch {}
	return savedSecret() === made ? made : undefined;
};

const inBoards = (some: boolean) => {
	if (!some) localStorage.removeItem(sentKey);
	else if (readSaved(sentKey) === null) remember(sentKey, '');
};

const ask = async (request: Request): Promise<Answer> => {
	if (!navigator.onLine) return { failed: 'offline' };
	try {
		const response = await fetch('/api/boards', {
			method: 'POST',
			body: JSON.stringify(request),
			keepalive: true,
			signal: AbortSignal.timeout(longestWait)
		});
		if (response.status === 429) return { failed: 'busy' };
		const answer: Answer | null = await response.json();
		return answer?.boards === true || (answer?.boards === false && answer.refused)
			? answer
			: { failed: 'unreachable' };
	} catch {
		return { failed: 'unreachable' };
	}
};

export const enter = async (
	entry: Entry
): Promise<{ board: string } | { problem: Refusal | Failure }> => {
	if (nicknameOf(entry.nickname) === undefined) return { problem: 'nickname' };
	const secret = savedSecret() ?? newSecret();
	if (secret === undefined) return { problem: 'storage' };
	const { board = '', refused, failed } = await ask({ ...entry, secret });
	const problem = refused ?? failed;
	if (problem) return { problem };
	if (!linkFormat.test(linkTo(board))) return { problem: 'unreachable' };
	inBoards(true);
	return { board };
};

const myBoards = async (): Promise<Listed[] | Failure> => {
	const secret = savedSecret();
	if (secret === undefined) return [];
	const answer = await ask({ action: 'list', secret });
	if (!Array.isArray(answer.list)) return answer.failed ?? 'unreachable';
	inBoards(answer.list.length > 0);
	return answer.list;
};

export const sendScore = async (score: readonly number[]) => {
	const secret = savedSecret();
	if (secret === undefined || readSaved(sentKey) === `${score}`) return;
	const { saved, refused } = await ask({ action: 'score', secret, score });
	if (refused === 'gone') inBoards(false);
	else if (saved === true) remember(sentKey, `${score}`);
};

const invited = async (board: string): Promise<Visit> => {
	const { members = 0, refused, failed } = await ask({ action: 'look', board });
	if (refused) return { view: 'gone' };
	if (failed || !(members > 0)) return { view: failed ?? 'unreachable' };
	return members < mostMembers ? { view: 'join', board, members } : { view: 'full' };
};

export const visit = async (link: string): Promise<Visit> => {
	const board = linkFormat.exec(link)?.groups?.board;
	if (link !== '#board' && board === undefined)
		return { view: /^#board=(?:1|$)/u.test(link) ? 'cut' : 'version' };
	const boards = await myBoards();
	if (!Array.isArray(boards)) return { view: boards };
	return board === undefined || boards.some((mine) => mine.board === board)
		? { view: 'list', boards }
		: invited(board);
};
