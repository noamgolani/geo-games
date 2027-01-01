import { expect, test } from 'vitest';
import { lookFaults } from './landscape.ts';

const share = {
	name: 'share',
	lang: 'he',
	width: 874,
	height: 338,
	titleLines: 1,
	safe: { left: 62, right: 62, bottom: 20 },
	content: { left: 331, right: 62, bottom: 24 },
	scrolls: 0,
	broken: [],
	rows: 0
};

test('a window clear of the camera and the home bar has no faults, also exactly at the edge', () => {
	expect(lookFaults(share)).toEqual([]);
	expect(lookFaults({ ...share, content: { ...share.content, bottom: 20 } })).toEqual([]);
});

test('content under the camera or the home bar is a fault', () => {
	expect(lookFaults({ ...share, content: { ...share.content, right: 16 } })).toEqual([
		'share (he) has content 16 px from the right edge, inside the 62 px the phone keeps for itself'
	]);
	expect(lookFaults({ ...share, content: { left: 16, right: 331, bottom: 8 } })).toHaveLength(2);
});

test('a window that scrolls may continue below the screen, but not under the camera', () => {
	const long = { ...share, content: { left: 331, right: 62, bottom: -400 }, scrolls: 424 };
	expect(lookFaults(long)).toEqual([]);
	expect(lookFaults({ ...long, content: { ...long.content, right: 16 } })).toHaveLength(1);
});

test('a phone without a safe area proves nothing, so it is a fault', () => {
	expect(lookFaults({ ...share, safe: { left: 0, right: 0, bottom: 0 } })).toHaveLength(1);
});

test('the Hebrew title of the page stays on one line, and the English one may wrap', () => {
	const page = { ...share, name: 'page', titleLines: 2 };
	expect(lookFaults(page)).toEqual(['the title of the page takes 2 lines']);
	expect(lookFaults({ ...page, lang: 'en' })).toEqual([]);
	expect(lookFaults({ ...page, name: 'share' })).toEqual([]);
});

test('a board shows the text of two rows or more, and breaks no nickname inside a word', () => {
	const board = { ...share, name: 'board', rows: 2 };
	expect(lookFaults(board)).toEqual([]);
	expect(lookFaults({ ...board, rows: 1 })).toEqual(['board (he) shows the text of 1 rows']);
	expect(lookFaults({ ...board, broken: ['Alexandra'] })).toEqual([
		'board (he) breaks the nickname Alexandra inside a word'
	]);
});
