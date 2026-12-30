import type { Matcher, Progress } from './engine';
import type { Question, Screen } from './run-move';

type Game = {
	lookup?: Matcher;
	shown: Progress;
	other: Progress;
	saved?: (hard: boolean) => Progress | undefined;
};

export { firstUse } from './first-use.svelte.ts';
export type { Words } from './run-move';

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

const arriving = async (link: string) => {
	try {
		const { arrive } = await import('./run-move.ts');
		return arrive;
	} catch (error) {
		putBack(link);
		throw error;
	}
};

export const mover = (game: () => Game, tell: Screen['say']) => {
	let question: Question | undefined = $state.raw();
	let link = '';

	const ask = (asked?: Question) => {
		question = asked;
	};

	const close = () => {
		question = undefined;
		link = '';
	};

	const screen: Screen = {
		ask,
		say: (line, run) => {
			close();
			tell(line, run);
		}
	};

	const open = async () => {
		if (link === '' || !game().lookup) return;
		const arrive = await arriving(link);
		const { lookup } = game();
		if (lookup && link) arrive(lookup, link, ownRun(game), screen);
	};

	return {
		get question() {
			return question;
		},
		open,
		leave: (event: Event, askable: boolean) =>
			question && askable ? event.preventDefault() : putBack(link),
		take: () => {
			const taken = takeLink();
			if (taken === '') return;
			link = taken;
			void open();
		},
		send: async () => {
			const { depart } = await import('./run-move.ts');
			const { lookup, shown } = game();
			if (lookup) depart(lookup, shown, location.origin + location.pathname, screen);
		},
		close
	};
};
