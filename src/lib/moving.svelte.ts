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

export const mover = (game: () => Game, tell: Screen['say']) => {
	let question: Question | undefined = $state.raw();
	let link = '';

	const screen: Screen = {
		ask: (asked) => {
			question = asked;
		},
		say: (line, run) => {
			question = undefined;
			tell(line, run);
		}
	};

	const open = async () => {
		if (link === '' || !game().lookup) return;
		const opened = link;
		link = '';
		const { arrive } = await import('./run-move.ts');
		const own = (hard: boolean) => {
			const { shown, other, saved } = game();
			return saved?.(hard) ?? (hard === shown.hard ? shown : other);
		};
		const { lookup } = game();
		if (lookup) arrive(lookup, opened, own, screen);
	};

	return {
		get question() {
			return question;
		},
		open,
		take: () => {
			const { hash, pathname, search } = location;
			if (!hash.startsWith('#run=')) return;
			link = hash;
			history.replaceState(history.state, '', pathname + search);
			void open();
		},
		send: async () => {
			const { depart } = await import('./run-move.ts');
			const { lookup, shown } = game();
			if (lookup) depart(lookup, shown, location.origin + location.pathname, screen);
		},
		close: () => {
			question = undefined;
		}
	};
};
