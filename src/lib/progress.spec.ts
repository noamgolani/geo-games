import { expect, test } from 'vitest';
import sample from './sample-streets.json';
import {
	guess,
	loadProgress,
	matcher,
	newProgress,
	type Progress,
	progressKey,
	saveProgress,
	union
} from './engine';
import { unpack } from './streets';

const file = unpack(sample);
const lookup = matcher(file);

const play = (...texts: string[]) =>
	texts.reduce((progress, text) => guess(lookup, progress, text).progress, newProgress());

test('saved progress restores the same named streets', () => {
	let progress = newProgress();
	for (const name of ['רוטשילד', 'דיזנגוף']) progress = guess(lookup, progress, name).progress;
	const restored = loadProgress(file, saveProgress(progress));
	expect(restored).toEqual(progress);
	expect(guess(lookup, restored, 'אלנבי').progress.named).toEqual([105, 101, 104]);
});

test('saved progress names streets by code', () => {
	const progress = guess(lookup, newProgress(), 'דיזנגוף').progress;
	expect(JSON.parse(saveProgress(progress))).toEqual({
		named: [101],
		beaches: []
	});
});

test('a saved code that is not in the street file is ignored', () => {
	expect(loadProgress(file, '{"named":[101,2226,104]}').named).toEqual([101, 104]);
});

test('streets and shore places from a newer file stay in the saved run until it is cleared', () => {
	const newer = loadProgress(file, '{"named":[9001,101],"beaches":[77]}');
	const { progress } = guess(lookup, newer, 'אלנבי');
	const text = '{"named":[101,104,9001],"beaches":[77]}';
	expect(saveProgress(progress)).toBe(text);
	expect(saveProgress(loadProgress(file, text))).toBe(text);
	expect(saveProgress(union(play('אלנבי'), newer))).toBe('{"named":[104,101,9001],"beaches":[77]}');
	const other = loadProgress(file, '{"named":[9002]}');
	expect(saveProgress(union(newer, other))).toBe('{"named":[101,9001,9002],"beaches":[77]}');
});

test('codes from a newer file never make a saved run too long to load', () => {
	const strange = Array.from({ length: 16_600 }, (_, index) => 10_000 + index);
	const full = loadProgress(file, JSON.stringify({ named: strange }));
	expect(full.unknown?.named).toHaveLength(16_600);
	const { progress } = guess(lookup, full, 'דיזנגוף');
	const grown = { ...progress, beaches: strange.slice(0, 200) };
	expect(loadProgress(file, saveProgress(grown)).named).toEqual([101]);
});

test('saved codes that are not whole street codes, or repeat, are ignored', () => {
	const saved = '{"named":[101,"104",101.5,null,[103],{"code":102},101,103]}';
	expect(loadProgress(file, saved).named).toEqual([101, 103]);
});

test('fields the loader does not know are ignored', () => {
	expect(loadProgress(file, '{"named":[102],"ended":false,"hints":3}')).toEqual({
		named: [102],
		beaches: [],
		hard: false
	});
});

test('missing, broken or foreign saved progress starts a new game', () => {
	for (const saved of [
		null,
		'',
		'not json',
		'{"named":',
		'null',
		'5',
		'"101"',
		'[101]',
		'{}',
		'{"named":101}'
	])
		expect(loadProgress(file, saved)).toEqual(newProgress());
});

test('saved progress too long to be real starts a new game', () => {
	const saved = JSON.stringify({ named: Array.from({ length: 1_000_000 }, () => 101) });
	expect(loadProgress(file, saved)).toEqual(newProgress());
});

test('a run saved as over loads as an ordinary run in both modes, keeps its streets and plays on', () => {
	const over = '{"named":[101,104],"beaches":[],"ended":true}';
	for (const [hard, streets] of [
		[false, lookup],
		[true, touching]
	] as const) {
		const loaded = loadProgress(file, over, hard);
		expect(loaded).toEqual({ named: [101, 104], beaches: [], hard });
		const { added, progress } = guess(streets, loaded, 'רוטשילד');
		expect(added).toEqual([105]);
		expect(saveProgress(progress)).toBe('{"named":[101,104,105],"beaches":[]}');
	}
});

const touching = matcher({
	...file,
	streets: file.streets.map((street) => ({ ...street, lines: [[[34.77, 32.08]]] }))
});

const loadFrom = (saved: Map<string, string>, hard: boolean) =>
	loadProgress(file, saved.get(progressKey(hard)) ?? null, hard);

test('each mode saves and loads its own run, and neither holds the other’s streets', () => {
	const saved = new Map<string, string>();
	const keep = (progress: Progress) =>
		saved.set(progressKey(progress.hard), saveProgress(progress));
	keep(play('דיזנגוף', 'רוטשילד'));
	expect(loadFrom(saved, true)).toEqual(newProgress(true));
	keep(guess(touching, loadFrom(saved, true), 'אלנבי').progress);
	expect(loadFrom(saved, false)).toEqual({
		named: [101, 105],
		beaches: [],
		hard: false
	});
	expect(loadFrom(saved, true)).toEqual({ named: [104], beaches: [], hard: true });
	keep(guess(touching, loadFrom(saved, true), 'דיזנגוף').progress);
	expect(loadFrom(saved, false)).toEqual({
		named: [101, 105],
		beaches: [],
		hard: false
	});
	expect(loadFrom(saved, true)).toEqual({
		named: [104, 101],
		beaches: [],
		hard: true
	});
	keep(newProgress(true));
	expect(loadFrom(saved, false)).toEqual({
		named: [101, 105],
		beaches: [],
		hard: false
	});
	expect(loadFrom(saved, true)).toEqual(newProgress(true));
});

test('progress saved before hard mode is found as the normal run', () => {
	const saved = new Map([['geo-games:progress', '{"named":[101,104],"ended":true}']]);
	expect(loadFrom(saved, false)).toEqual({
		named: [101, 104],
		beaches: [],
		hard: false
	});
	expect(loadFrom(saved, true)).toEqual(newProgress(true));
});

test('a data refresh keeps every street the file still has in both runs, touching or not', () => {
	const saved = '{"named":[101,2226,107],"ended":false}';
	for (const hard of [false, true])
		expect(loadProgress(file, saved, hard)).toEqual({
			named: [101, 107],
			beaches: [],
			hard,
			unknown: { named: [2226], beaches: [] }
		});
});

test('broken saved progress starts a new hard-mode run in hard mode', () => {
	for (const saved of ['not json', '{}', '0'.repeat(100_001)])
		expect(loadProgress(file, saved, true)).toEqual(newProgress(true));
});
