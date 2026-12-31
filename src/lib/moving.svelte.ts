import {
	type Matcher,
	newProgress,
	type Progress,
	progressKey,
	saveProgress,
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
	en: 'That did not load. Try again',
	failed: true
};

const unopened = {
	he: 'לא הצלחנו לפתוח את הקישור. נסו שוב.',
	en: 'We could not open the link. Try again.'
};

type Tell = (line: Words, run?: Progress, again?: () => void) => void;

const ownRun = (game: () => Game) => (hard: boolean) => {
	const { shown, other, saved } = game();
	const open = hard === shown.hard ? shown : other;
	const kept = saved?.(hard);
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

const takeLink = () => {
	const { hash, pathname, search } = location;
	if (!hash.startsWith('#run=')) return '';
	history.replaceState(history.state, '', pathname + search);
	return hash;
};

const putBack = (link: string) => {
	if (link !== '') history.replaceState(history.state, '', link);
};

const load = (link: string, tell: Tell, again: () => void, line = unloaded) =>
	import('./Dialogs.svelte').catch((): undefined => {
		putBack(link);
		tell(line, undefined, again);
	});

export const mover = (game: () => Game, tell: Tell) => {
	let question: Question | undefined = $state.raw();
	let link = '';

	const close = () => {
		question = undefined;
		link = '';
	};

	const screen: Screen = {
		ask: (asked) => {
			question = asked;
		},
		say: (line, run) => {
			close();
			tell(line, run);
		}
	};

	const open = async () => {
		if (link === '' || !game().lookup) return;
		const moves = await load(link, tell, take, unopened);
		const { lookup } = game();
		if (lookup && link) moves?.arrive(lookup, link, refreshed(game), screen);
	};

	const take = () => {
		const taken = takeLink();
		link = taken || link;
		if (taken) void open();
	};

	const send = async () => {
		const moves = await load(link, tell, send);
		const { lookup, shown } = game();
		if (lookup) moves?.depart(lookup, shown, location.origin + location.pathname, screen);
	};

	return {
		get question() {
			return question;
		},
		open,
		leave: (event: Event, askable: boolean) =>
			question && askable ? event.preventDefault() : putBack(link),
		take,
		send,
		close
	};
};
