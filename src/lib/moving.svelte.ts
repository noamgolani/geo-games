import type { Matcher, Progress } from './engine';
import type { Question, Screen, Words } from './run-move';

type Game = {
	lookup?: Matcher;
	shown: Progress;
	other: Progress;
	saved?: (hard: boolean) => Progress | undefined;
};

export { firstUse } from './first-use.svelte.ts';
export type { Words } from './run-move';

export const unloaded = { he: 'הטעינה נכשלה. נסו שוב', en: 'That did not load. Try again' };

type Tell = (line: Words, run?: Progress, again?: () => void) => void;

const ownRun = (game: () => Game) => (hard: boolean) => {
	const { shown, other, saved } = game();
	return saved?.(hard) ?? (hard === shown.hard ? shown : other);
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

const load = (link: string, tell: Tell, again: () => void) =>
	import('./run-move.ts').catch((): undefined => {
		putBack(link);
		tell(unloaded, undefined, again);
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
		const moves = await load(link, tell, take);
		const { lookup } = game();
		if (lookup && link) moves?.arrive(lookup, link, ownRun(game), screen);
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
