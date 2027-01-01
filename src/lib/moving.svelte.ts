import {
	type Matcher,
	newProgress,
	type Progress,
	progressKey,
	saveProgress,
	type NameFile,
	union
} from './engine';
import type { Question, Screen, Words } from './run-move';
import { readSaved } from './saved.ts';

type Game = {
	lookup?: Matcher;
	shown: Progress;
	other: Progress;
	saved?: (hard: boolean) => Progress | undefined;
	show?: (run: Progress) => void;
};

export { firstUse } from './first-use.svelte.ts';
export { readSaved };
export type { Words } from './run-move';

export const unloaded: Words = {
	he: 'הטעינה נכשלה. נסו שוב',
	en: "That didn't load. Try again.",
	failed: true
};

const unopened = {
	he: 'לא הצלחנו לפתוח את הקישור. נסו שוב.',
	en: "We couldn't open the link. Try again."
};

type Tell = (line: Words, run?: Progress, again?: () => void) => void;

const ownRun = (game: () => Game) => (hard?: boolean) => {
	const { shown, other, saved } = game();
	const open = hard === other.hard ? other : shown;
	const kept = saved?.(open.hard);
	const run = kept ? union(open, kept) : open;
	return saveProgress(run) === saveProgress(open) ? open : run;
};

const refreshed = (game: () => Game) => {
	const { shown, other, show } = game();
	for (const open of [shown, other]) {
		const own = ownRun(game)(open.hard);
		if (own !== open) show?.(own);
	}
	return ownRun(game);
};

export const follow = (
	game: () => Game,
	{ key, newValue }: Pick<StorageEvent, 'key' | 'newValue'>
) => {
	const { shown, other, saved, show } = game();
	for (const open of [shown, other]) {
		if (key !== progressKey(open.hard)) continue;
		const cleared = newProgress(open.hard);
		const kept = newValue === saveProgress(cleared) ? cleared : open;
		show?.(union(kept, saved?.(open.hard) ?? kept));
	}
};

export const catchUp = (
	game: () => Game,
	{ persisted }: Pick<PageTransitionEvent, 'persisted'>
) => {
	const { shown, other, saved, show } = game();
	const empty = saveProgress(newProgress());
	for (const open of persisted ? [shown, other] : []) {
		const kept = saved?.(open.hard);
		const text = kept ? saveProgress(kept) : empty;
		const readable = text !== empty || readSaved(progressKey(open.hard)) === empty;
		if (kept && readable && text !== saveProgress(open)) show?.(kept);
	}
};

export const keepUp = (game: () => Game) => {
	addEventListener('storage', (event) => follow(game, event));
	addEventListener('pageshow', (event) => catchUp(game, event));
};

export const loadBoards = () => import('./boards.ts');

export const keepScore = (
	file: Pick<NameFile, 'streets'>,
	load: () => Promise<Pick<typeof import('./boards.ts'), 'keepSending'>> = loadBoards
) =>
	readSaved('boards-sent') === null
		? undefined
		: load().then(
				(boards) => boards.keepSending(file),
				() => {}
			);

const putInAddress = (address: string) => {
	if (address !== '') history.replaceState(history.state, '', address);
};

const takeLink = () => {
	const { hash, pathname, search } = location;
	if (!/^#(run=|board)/u.test(hash)) return '';
	putInAddress(pathname + search);
	return hash;
};

type Moves = typeof import('./Dialogs.svelte');

const loader =
	(game: () => Game, tell: Tell) =>
	async (
		use: (moves: Moves, lookup: Matcher) => Promise<void> | void,
		again: () => void,
		link: string
	) => {
		try {
			const moves = await import('./Dialogs.svelte');
			const { lookup } = game();
			if (!lookup) throw new Error('No streets yet');
			await use(moves, lookup);
		} catch {
			putInAddress(link);
			tell(link.includes('=') ? unopened : unloaded, undefined, again);
		}
	};

const departing =
	(game: () => Game, screen: Screen) =>
	({ depart }: Moves, lookup: Matcher) =>
		depart(lookup, game().shown, screen);

export const mover = (game: () => Game, tell: Tell) => {
	let question: Question | undefined = $state.raw();
	let link = '';
	const load = loader(game, tell);

	const close = () => {
		question = undefined;
		link = '';
	};

	const screen: Screen = {
		close,
		ask: (asked) => {
			question = asked;
		},
		say: (line, run) => {
			close();
			tell(line, run);
		}
	};

	const open = async () => {
		if (link !== '' && game().lookup)
			await load(({ arrive }, lookup) => arrive(lookup, link, refreshed(game), screen), take, link);
	};

	const go = (to: string) => {
		link = to || link;
		if (to) void open();
	};

	const take = () => go(takeLink());

	const boards = () => go('#board');

	const send = () => load(departing(game, screen), send, link);

	return {
		get question() {
			return question;
		},
		open,
		leave: (event: Event, askable: boolean) =>
			question && askable ? event.preventDefault() : putInAddress(link),
		take,
		boards,
		send,
		close
	};
};
