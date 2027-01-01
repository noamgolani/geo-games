import { expect, test } from 'vitest';
import { lookFaults, timed } from './landscape.ts';

const share = {
	name: 'share',
	lang: 'he',
	width: 874,
	height: 338,
	titleLines: 1,
	safe: { left: 62, right: 62, bottom: 20 },
	content: { left: 331, right: 62, top: 46, bottom: 24 },
	scrolls: 0,
	cut: [],
	wrapped: [],
	broken: [],
	rows: 0,
	ended: 0
};

test('a window clear of the camera and the home bar has no faults, also exactly at the edge', () => {
	expect(lookFaults(share)).toEqual([]);
	expect(lookFaults({ ...share, content: { ...share.content, bottom: 20 } })).toEqual([]);
});

test('content under the camera or the home bar is a fault', () => {
	expect(lookFaults({ ...share, content: { ...share.content, right: 16 } })).toEqual([
		'share (he) has content 16 px from the right edge, inside the 62 px the phone keeps for itself'
	]);
	expect(
		lookFaults({ ...share, content: { left: 16, right: 331, top: 46, bottom: 8 } })
	).toHaveLength(2);
});

test('a window that scrolls must end above the home bar too, and no window starts above the screen', () => {
	const long = { ...share, scrolls: 424 };
	expect(lookFaults(long)).toEqual([]);
	expect(lookFaults({ ...long, content: { ...long.content, bottom: 4 } })).toHaveLength(1);
	expect(lookFaults({ ...long, content: { ...long.content, top: -12 } })).toEqual([
		'share (he) starts 12 px above the screen'
	]);
});

test('text that is cut off is a fault, and so is a button of the boards on two lines', () => {
	expect(lookFaults({ ...share, cut: ['Refresh'] })).toEqual(['share (he) cuts off "Refresh"']);
	const two = { ...share, wrapped: ['Clear and replace'] };
	expect(lookFaults(two)).toEqual([]);
	expect(lookFaults({ ...two, name: 'board-list' })).toEqual([
		'board-list (he) has the button "Clear and replace" on two lines'
	]);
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
	expect(lookFaults({ ...board, name: 'board-blocked', rows: 1 })).toHaveLength(1);
	expect(lookFaults({ ...board, name: 'board-end', rows: 1 })).toEqual([]);
	expect(lookFaults({ ...board, broken: ['Alexandra'] })).toEqual([
		'board (he) breaks the nickname Alexandra inside a word'
	]);
});

test('each look is given the seconds since the look before it', () => {
	const looks = [
		{ name: 'share', ended: 3200 },
		{ name: 'page', ended: 5000 }
	];
	expect(timed(looks, 1000)).toEqual([
		{ name: 'share', seconds: 2.2 },
		{ name: 'page', seconds: 1.8 }
	]);
});
