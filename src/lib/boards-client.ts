import { randomText, secretFormat } from './boards-rules.ts';

export type Listed = { board: string; members: number; names: string[] };

export type Failure = 'storage' | 'offline' | 'busy' | 'unreachable';

type Answer = { boards?: boolean; refused?: string; list?: Listed[]; failed?: Failure };

type Request = {
	action: string;
	secret?: string;
	board?: string;
	nickname?: string;
	score?: number[];
};

const secretKey = 'boards-secret';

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

const ask = async (request: Request): Promise<Answer> => {
	if (!navigator.onLine) return { failed: 'offline' };
	try {
		const response = await fetch('/api/boards', {
			method: 'POST',
			body: JSON.stringify(request),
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

export const enter = (request: Request): Promise<Answer> => {
	const secret = savedSecret() ?? newSecret();
	return secret === undefined
		? Promise.resolve({ failed: 'storage' })
		: ask({ ...request, secret });
};

export const myBoards = async (): Promise<Listed[] | Failure> => {
	const secret = savedSecret();
	if (secret === undefined) return [];
	const answer = await ask({ action: 'list', secret });
	return answer.failed ?? (Array.isArray(answer.list) ? answer.list : 'unreachable');
};
