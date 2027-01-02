import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const script = /<script>(.*?)<\/script>/su.exec(readFileSync('src/app.html', 'utf8'))?.[1] ?? '';
export const appOf = (version: string) => `./_app/immutable/entry/app.${version}.js`;
export const streets = '/_app/immutable/assets/streets.4rNlPuHW.json';
const styles = readFileSync('src/routes/page.css', 'utf8');
const loading =
	/body:not\(:has\((.+?)\)\) \.slow \{\s*display: none/u.exec(styles)?.[1] ?? 'no such rule';
const pageOf = (version: string) =>
	`<link rel="preload" href="${streets}" as="fetch"><link href="${appOf(version)}" rel="modulepreload">`;

type Visit = {
	event?: string;
	linked?: boolean;
	map?: 'drawn' | 'failed';
	named?: number;
	open?: number;
	stay?: number;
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

const clockOf = (waits: number[]) => {
	const early: { done: () => void; wait: number }[] = [];
	let passed: number | undefined;
	const now = () => (passed ?? 0) + total(waits);
	const due = () => {
		for (const { done } of early.splice(0, early[0] && early[0].wait <= now() ? 1 : 0)) done();
	};
	return {
		now,
		setTimeout: (done: () => void, wait: number) => {
			if (passed === undefined) return void early.push({ done, wait });
			waits.push(wait);
			queueMicrotask(() => {
				due();
				done();
			});
		},
		run: async (open: number, stay: number, event?: () => void) => {
			passed = open;
			due();
			event?.();
			await new Promise((done) => {
				setImmediate(done);
			});
			passed = stay;
			due();
		}
	};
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
		className: 'unloaded',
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

const pageWith =
	(parts: Record<string, () => object | boolean | undefined>) => (selector: string) =>
		parts[selector]?.() || null;

const toldBy = ({ hidden, className }: { hidden: boolean; className: string }, named: boolean) => {
	const slow = className.includes('slow');
	if (hidden || (slow && named)) return false;
	return slow ? 'slow' : true;
};

export const visit = async ({
	event = 'unhandledrejection',
	linked = true,
	map,
	named = map ? 0 : Infinity,
	open = 0,
	stay = open,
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
	const handlers = new Map<string, () => void>();
	const notice = noticeOf(waits, toldAt);
	const clock = clockOf(waits);
	const querySelector = pageWith({
		'.unloaded': () => notice,
		'link[href*="/entry/app."]': () => linked && { getAttribute: () => appOf(own) },
		'.map': () => map && { hasAttribute: () => map === 'failed' },
		'.mode :disabled': () => clock.now() < named
	});
	let reloads = 0;
	const context = {
		document: { querySelector },
		location: { href: 'https://game.test/', reload: () => (reloads += 1) },
		performance: { getEntriesByType: () => asked.map((name) => ({ name })) },
		AbortSignal,
		Event,
		dispatchEvent: () => !stays,
		setTimeout: clock.setTimeout,
		fetch: (url: string) =>
			answered(answer?.(url, total(waits))) ??
			network({ served, filesOk: filesOk && total(waits) >= missingFor, missing, offline })(url),
		addEventListener: (name: string, handler: () => void) => handlers.set(name, handler)
	};
	Object.defineProperty(context, 'sessionStorage', { get: storageOf(storage, blocked) });
	runInNewContext(script, context);
	await clock.run(open, stay, handlers.get(event));
	return { reloads, told: toldBy(notice, !querySelector(loading)) };
};
