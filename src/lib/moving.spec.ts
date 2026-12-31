import { readFileSync } from 'node:fs';
import { afterEach, expect, test, vi } from 'vitest';
import {
	guess,
	loadProgress,
	matcher,
	type Matcher,
	newProgress,
	type Progress,
	unpack
} from './engine';
import { mover } from './moving.svelte';
import { linkOf } from './run-link';
import type { Screen } from './run-move';

const file = unpack(JSON.parse(readFileSync('static/streets.json', 'utf8')));
const lookup = matcher(file);
const { progress: run } = guess(lookup, newProgress(), 'דיזנגוף');
const link = linkOf(lookup, run) ?? 'refused';

const visit = (hash: string) => {
	const replaceState = vi.fn<History['replaceState']>();
	vi.stubGlobal('location', { hash, pathname: '/', search: '?a=1' });
	vi.stubGlobal('history', { state: { kept: true }, replaceState });
	return replaceState;
};

afterEach(() => {
	vi.unstubAllGlobals();
});

test('a link leaves the address at once and waits for the street file before it opens', async () => {
	const replaceState = visit(link);
	const tell = vi.fn<Screen['say']>();
	let ready: Matcher | undefined;
	const moving = mover(
		() => ({ lookup: ready, shown: newProgress(), other: newProgress(true) }),
		tell
	);
	moving.take();
	expect(replaceState).toHaveBeenCalledExactlyOnceWith({ kept: true }, '', '/?a=1');
	await moving.open();
	expect(tell).not.toHaveBeenCalled();
	ready = lookup;
	await moving.open();
	expect(tell).toHaveBeenCalledExactlyOnceWith(expect.anything(), run);
	await moving.open();
	expect(tell).toHaveBeenCalledOnce();
});

test('another address is left alone', async () => {
	const replaceState = visit('#stats');
	const tell = vi.fn<Screen['say']>();
	const moving = mover(() => ({ lookup, shown: run, other: newProgress(true) }), tell);
	moving.take();
	await moving.open();
	expect(replaceState).not.toHaveBeenCalled();
	expect(tell).not.toHaveBeenCalled();
});

test('the question stays until it is answered or closed, and only an answer tells the page', async () => {
	visit(link);
	const own = guess(lookup, newProgress(), 'אלנבי').progress;
	const tell = vi.fn<Screen['say']>();
	const moving = mover(() => ({ lookup, shown: newProgress(true), other: own }), tell);
	moving.take();
	await vi.waitFor(() => expect(moving.question?.choices).toHaveLength(2));
	const join = moving.question?.choices[0];
	moving.close();
	expect(moving.question).toBeUndefined();
	expect(tell).not.toHaveBeenCalled();
	join?.act();
	expect(tell).toHaveBeenCalledOnce();
});

test('a link opened in an old tab asks when a newer run was saved since the tab loaded', async () => {
	visit(link);
	const newer = guess(lookup, newProgress(), 'אלנבי').progress;
	const tell = vi.fn<Screen['say']>();
	const moving = mover(
		() => ({
			lookup,
			shown: newProgress(),
			other: newProgress(true),
			saved: () => newer
		}),
		tell
	);
	moving.take();
	await vi.waitFor(() => expect(moving.question?.choices).toHaveLength(2));
	expect(moving.question?.body.en).toContain('Here: 1 street.');
	expect(tell).not.toHaveBeenCalled();
});

const other = newProgress(true);

const reading = (text: string) => (hard: boolean) => loadProgress(file, text, hard);

test.each([
	['another tab started over', '{"named":[],"beaches":[]}'],
	['the saved text is damaged', '{"named":[1']
])('an old tab that still shows a run asks before a link replaces it when %s', async (_, text) => {
	visit(link);
	const shown = guess(lookup, newProgress(), 'אלנבי').progress;
	const tell = vi.fn<Screen['say']>();
	const show = vi.fn<(run: Progress) => void>();
	const moving = mover(() => ({ lookup, shown, other, saved: reading(text), show }), tell);
	moving.take();
	await vi.waitFor(() => expect(moving.question?.choices).toHaveLength(2));
	expect(moving.question?.body.en).toContain('Here: 1 street.');
	expect(show).not.toHaveBeenCalled();
	expect(tell).not.toHaveBeenCalled();
});

const savedRun = (hard: boolean) => [run][Number(hard)];

test('an old tab shows the saved run when the link adds nothing, unless its own run would be lost', async () => {
	const allenby = guess(lookup, newProgress(), 'אלנבי').progress;
	const shows = async (shown: Progress) => {
		visit(link);
		const tell = vi.fn<Screen['say']>();
		const show = vi.fn<(newer: Progress) => void>();
		mover(() => ({ lookup, shown, other, saved: savedRun, show }), tell).take();
		await vi.waitFor(() => expect(tell).toHaveBeenCalledOnce());
		expect(tell.mock.calls[0]?.[0].en).toBe('The game from the link is already here');
		expect(tell.mock.calls[0]?.[1]).toBeUndefined();
		return show.mock.calls;
	};
	expect(await shows(newProgress())).toEqual([[run]]);
	expect(await shows(allenby)).toEqual([]);
});

test('a street named while the question is open is in the joined run', async () => {
	visit(link);
	const played = { shown: guess(lookup, newProgress(), 'אלנבי').progress };
	const tell = vi.fn<Screen['say']>();
	const moving = mover(() => ({ lookup, shown: played.shown, other: newProgress(true) }), tell);
	moving.take();
	await vi.waitFor(() => expect(moving.question?.choices).toHaveLength(2));
	played.shown = guess(lookup, played.shown, 'בן יהודה').progress;
	moving.question?.choices[0]?.act();
	expect(tell.mock.calls[0]?.[1]?.named).toEqual([...played.shown.named, ...run.named]);
});

const leaving = () => new Event('recover', { cancelable: true });

test('a page that reloads before the link was opened gets the link back in its address', () => {
	const replaceState = visit(link);
	const moving = mover(
		() => ({ shown: newProgress(), other: newProgress(true) }),
		vi.fn<Screen['say']>()
	);
	moving.take();
	const event = leaving();
	moving.leave(event, false);
	expect(event.defaultPrevented).toBe(false);
	expect(replaceState).toHaveBeenLastCalledWith({ kept: true }, '', link);
});

test('the page stays while the question is open, and an answered link does not come back', async () => {
	const replaceState = visit(link);
	const own = guess(lookup, newProgress(), 'אלנבי').progress;
	const moving = mover(
		() => ({ lookup, shown: own, other: newProgress(true) }),
		vi.fn<Screen['say']>()
	);
	moving.take();
	await vi.waitFor(() => expect(moving.question).toBeDefined());
	const asked = leaving();
	moving.leave(asked, true);
	expect(asked.defaultPrevented).toBe(true);
	moving.close();
	const closed = leaving();
	moving.leave(closed, true);
	expect(closed.defaultPrevented).toBe(false);
	expect(replaceState).toHaveBeenCalledOnce();
});

test('a question whose dialog did not load lets the page reload with the link in its address', async () => {
	const replaceState = visit(link);
	const own = guess(lookup, newProgress(), 'אלנבי').progress;
	const moving = mover(
		() => ({ lookup, shown: own, other: newProgress(true) }),
		vi.fn<Screen['say']>()
	);
	moving.take();
	await vi.waitFor(() => expect(moving.question).toBeDefined());
	const event = leaving();
	moving.leave(event, false);
	expect(event.defaultPrevented).toBe(false);
	expect(replaceState).toHaveBeenLastCalledWith({ kept: true }, '', link);
});
