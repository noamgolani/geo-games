import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const script = /<script>(.*?)<\/script>/su.exec(readFileSync('src/app.html', 'utf8'))?.[1] ?? '';
export const appOf = (version: string) => `./_app/immutable/entry/app.${version}.js`;
export const streets = '/_app/immutable/assets/streets.4rNlPuHW.json';
const pageOf = (version: string) =>
	`<link rel="preload" href="${streets}" as="fetch"><link href="${appOf(version)}" rel="modulepreload">`;

type Visit = {
	event?: string;
	linked?: boolean;
	map?: 'drawn' | 'failed';
	stays?: boolean;
	served?: string;
	filesOk?: boolean;
	missing?: string;
	missingFor?: number;
	waits?: number[];
	offline?: boolean;
	storage?: Map<string, string>;
	blocked?: boolean;
	own?: string;
	asked?: string[];
	toldAt?: number[];
	answer?: (url: string, spent: number) => Answer;
};

export type Answer = { ok: boolean; page?: string };

const network =
	({
		served,
		filesOk,
		missing,
		offline
	}: Pick<Visit, 'served' | 'filesOk' | 'missing' | 'offline'>) =>
	(url: string) =>
		offline
			? Promise.reject(new TypeError('Failed to fetch'))
			: Promise.resolve({
					ok: url === 'https://game.test/' || (filesOk && url !== missing),
					text: () => Promise.resolve(pageOf(served ?? ''))
				});

const answered = (given?: Answer) =>
	given && Promise.resolve({ ok: given.ok, text: () => Promise.resolve(given.page ?? '') });

export const total = (waits: number[]) => waits.reduce((sum, wait) => sum + wait, 0);

const timer = (waits: number[]) => (done: () => void, wait: number) => {
	waits.push(wait);
	queueMicrotask(done);
};

const storageOf = (storage: Map<string, string>, blocked: boolean) => () => {
	if (blocked) throw new Error('storage blocked');
	return {
		getItem: (key: string) => storage.get(key) ?? null,
		setItem: (key: string, value: string) => storage.set(key, value)
	};
};

const noticeOf = (waits: number[], toldAt: number[]) => {
	const button = { addEventListener: () => {} };
	return {
		set hidden(hidden: boolean) {
			if (hidden) toldAt.length = 0;
			else if (toldAt.length === 0) toldAt.push(total(waits));
		},
		get hidden() {
			return toldAt.length === 0;
		},
		querySelector: () => button
	};
};

export const visit = async ({
	event = 'unhandledrejection',
	linked = true,
	map,
	stays = false,
	served = 'one',
	filesOk = true,
	missing,
	missingFor = 0,
	waits = [],
	offline = false,
	storage = new Map<string, string>(),
	blocked = false,
	own = 'one',
	asked = [],
	toldAt = [],
	answer
}: Visit) => {
	const link = { getAttribute: () => appOf(own) };
	const handlers = new Map<string, () => void>();
	const notice = noticeOf(waits, toldAt);
	const found = new Map<string, object>([
		['.unloaded', notice],
		...(linked ? [['link[href*="/entry/app."]', link] as const] : []),
		...(map ? [['.map', { hasAttribute: () => map === 'failed' }] as const] : [])
	]);
	let reloads = 0;
	const context = {
		document: { querySelector: (selector: string) => found.get(selector) ?? null },
		location: { href: 'https://game.test/', reload: () => (reloads += 1) },
		performance: { getEntriesByType: () => asked.map((name) => ({ name })) },
		AbortSignal,
		Event,
		dispatchEvent: () => !stays,
		setTimeout: timer(waits),
		fetch: (url: string) =>
			answered(answer?.(url, total(waits))) ??
			network({ served, filesOk: filesOk && total(waits) >= missingFor, missing, offline })(url),
		addEventListener: (name: string, handler: () => void) => handlers.set(name, handler)
	};
	Object.defineProperty(context, 'sessionStorage', { get: storageOf(storage, blocked) });
	runInNewContext(script, context);
	handlers.get(event)?.();
	await new Promise((done) => {
		setImmediate(done);
	});
	return { reloads, told: !notice.hidden };
};
