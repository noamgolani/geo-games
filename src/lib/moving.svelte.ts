import type { Matcher, Progress } from './engine';
import type { Question, Screen } from './run-move';

type Game = {
	lookup?: Matcher;
	shown: Progress;
	other: Progress;
	saved?: (hard: boolean) => Progress | undefined;
};

export type { Words } from './run-move';

const ownRun =
	({ shown, other, saved }: Game) =>
	(hard: boolean) =>
		saved?.(hard) ?? (hard === shown.hard ? shown : other);

const takeLink = () => {
	const { hash, pathname, search } = location;
	if (!hash.startsWith('#run=')) return '';
	history.replaceState(history.state, '', pathname + search);
	return hash;
};

const putBack = (link: string) => {
	if (link !== '') history.replaceState(history.state, '', link);
};

export const mover = (game: () => Game, tell: Screen['say']) => {
	let question: Question | undefined = $state.raw();
	let link = '';

	const ask = (asked?: Question) => {
		question = asked;
	};

	const screen: Screen = {
		ask,
		say: (line, run) => {
			question = undefined;
			tell(line, run);
		}
	};

	const open = async () => {
		if (link === '' || !game().lookup) return;
		try {
			const { arrive } = await import('./run-move.ts');
			const opened = link;
			link = '';
			const now = game();
			if (now.lookup && opened) arrive(now.lookup, opened, ownRun(now), screen);
		} catch (error) {
			putBack(link);
			throw error;
		}
	};

	return {
		get question() {
			return question;
		},
		open,
		leave: (event: Event) => (question ? event.preventDefault() : putBack(link)),
		take: () => {
			link = takeLink() || link;
			void open();
		},
		send: async () => {
			const { depart } = await import('./run-move.ts');
			const { lookup, shown } = game();
			if (lookup) depart(lookup, shown, location.origin + location.pathname, screen);
		},
		close: () => ask()
	};
};
