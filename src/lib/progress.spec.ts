import { expect, test } from 'vitest';
import sample from './sample-streets.json';
import { guess, loadProgress, matcher, newProgress, reveal, saveProgress, score } from './engine';
import type { StreetFile } from './streets';

const file = sample as StreetFile;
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
	expect(JSON.parse(saveProgress(progress))).toEqual({ named: [101], ended: false, hard: false });
});

test('a saved code that is not in the street file is ignored', () => {
	expect(loadProgress(file, '{"named":[101,2226,104]}').named).toEqual([101, 104]);
});

test('saved codes that are not whole street codes, or repeat, are ignored', () => {
	const saved = '{"named":[101,"104",101.5,null,[103],{"code":102},101,103]}';
	expect(loadProgress(file, saved).named).toEqual([101, 103]);
});

test('fields the loader does not know are ignored', () => {
	expect(loadProgress(file, '{"named":[102],"ended":false,"hints":3}')).toEqual({
		named: [102],
		ended: false,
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

test('a reveal ends the run and keeps the named streets', () => {
	const ended = reveal(play('דיזנגוף', 'אלנבי'));
	expect(ended).toEqual({ named: [101, 104], ended: true, hard: false });
});

test('a guess after the reveal matches but changes neither progress nor score', () => {
	const ended = reveal(play('דיזנגוף'));
	const result = guess(lookup, ended, 'אלנבי');
	expect(result.matched).toEqual([104]);
	expect(result.progress).toEqual(ended);
	expect(score(file, result.progress)).toEqual(score(file, ended));
});

test('an ended run is still ended after saving and loading, with the same score', () => {
	const ended = reveal(play('דיזנגוף', 'רוטשילד'));
	const restored = loadProgress(file, saveProgress(ended));
	expect(restored).toEqual(ended);
	expect(score(file, restored)).toEqual(score(file, ended));
});

test('progress saved before runs could end loads as not ended', () => {
	expect(loadProgress(file, '{"named":[101,104]}')).toEqual({
		named: [101, 104],
		ended: false,
		hard: false
	});
});

test('only a saved ended of exactly true ends the run', () => {
	for (const ended of ['"true"', '1', 'null', '{}', '[true]'])
		expect(loadProgress(file, `{"named":[101],"ended":${ended}}`).ended).toBe(false);
});

test('starting over after a reveal clears named streets, score and the end', () => {
	const ended = reveal(play('דיזנגוף', 'אלנבי'));
	expect(loadProgress(file, saveProgress(ended)).ended).toBe(true);
	const fresh = newProgress();
	expect(fresh).toEqual({ named: [], ended: false, hard: false });
	expect(score(file, fresh)).toEqual({ km: 0, percent: 0, named: 0, total: 15 });
	expect(guess(lookup, fresh, 'אלנבי').progress).toEqual({
		named: [104],
		ended: false,
		hard: false
	});
});

test('a hard-mode run is still in hard mode after saving, loading and a reveal', () => {
	const hard = guess(lookup, newProgress(true), 'דיזנגוף').progress;
	expect(loadProgress(file, saveProgress(hard))).toEqual({
		named: [101],
		ended: false,
		hard: true
	});
	expect(loadProgress(file, saveProgress(reveal(hard))).hard).toBe(true);
});

test('only a saved hard of exactly true is hard mode', () => {
	for (const hard of ['"true"', '1', 'null', '{}', '[true]'])
		expect(loadProgress(file, `{"named":[101],"ended":false,"hard":${hard}}`)).toEqual({
			named: [101],
			ended: false,
			hard: false
		});
});

test('a hard-mode run keeps every street the file still has, touching or not', () => {
	const saved = '{"named":[101,2226,107],"ended":false,"hard":true}';
	expect(loadProgress(file, saved)).toEqual({ named: [101, 107], ended: false, hard: true });
});
