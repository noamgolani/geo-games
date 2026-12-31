import { expect, test } from 'vitest';
import {
	loadProgress,
	newProgress,
	type Progress,
	progressKey,
	saveProgress,
	union
} from './engine';
import { follow } from './moving.svelte';
import sample from './sample-streets.json';
import { unpack } from './streets';

const file = unpack(sample);
const empty = saveProgress(newProgress());
const mixes = [[], [101], [104], [101, 104], [104, 105]];
const pairs = [false, true].flatMap((hard) =>
	mixes.flatMap((shown) => mixes.slice(1).map((kept) => ({ hard, shown, kept })))
);
const played = (named: number[], hard: boolean): Progress => ({ named, beaches: [], hard });

const tab = (shown: Progress, stored: { text: string }) => {
	const other = played([103], !shown.hard);
	const texts = new Map([
		[progressKey(shown.hard), () => stored.text],
		[progressKey(other.hard), () => saveProgress(other)]
	]);
	const game = {
		shown,
		other,
		saved: (hard: boolean) => loadProgress(file, texts.get(progressKey(hard))?.() ?? null, hard),
		show: (run: Progress) => {
			game.shown = run;
		}
	};
	const hear = (newValue: string | null, key: string | null = progressKey(shown.hard)) =>
		follow(() => game, { key, newValue });
	return { game, hear };
};

test.each(pairs)(
	'a tab follows a save, a clear and a replace elsewhere: hard $hard, shown $shown, saved $kept',
	({ hard, shown, kept }) => {
		const stored = { text: saveProgress(played(kept, hard)) };
		const { game, hear } = tab(played(shown, hard), stored);
		hear(stored.text);
		expect(game.shown).toEqual(union(played(shown, hard), played(kept, hard)));
		expect(game.other).toEqual(played([103], !hard));

		stored.text = empty;
		hear(empty);
		expect(game.shown).toEqual(newProgress(hard));

		game.shown = played(shown, hard);
		stored.text = saveProgress(played([102], hard));
		hear(empty);
		hear(stored.text);
		expect(game.shown.named).toEqual([102]);
	}
);

test('a clear that is heard late leaves what was saved after it', () => {
	const stored = { text: saveProgress(played([101, 104], false)) };
	const { game, hear } = tab(played([101, 104], false), stored);
	hear(empty);
	expect(game.shown.named).toEqual([101, 104]);
});

test('a save that is heard after this tab was cleared does not bring the run back', () => {
	const { game, hear } = tab(newProgress(), { text: empty });
	hear(saveProgress(played([101, 104], false)));
	expect(game.shown).toEqual(newProgress());
});

test.each([
	['damaged text', '{"named":[1', undefined],
	['removed text', null, undefined],
	['emptied storage', null, null],
	['another key', empty, 'language']
])('a tab keeps its run after %s', (_, text, key) => {
	const { game, hear } = tab(played([101], false), { text: String(text) });
	hear(text, key);
	expect(game.shown).toEqual(played([101], false));
});

test('streets from a newer file reach an old tab and leave it with a clear', () => {
	const stored = { text: '{"named":[101,9001],"beaches":[]}' };
	const { game, hear } = tab(played([104], false), stored);
	hear(stored.text);
	expect(saveProgress(game.shown)).toBe('{"named":[104,101,9001],"beaches":[]}');
	stored.text = empty;
	hear(empty);
	expect(saveProgress(game.shown)).toBe(empty);
});
