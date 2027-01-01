import { expect, test } from 'vitest';
import { sideFaults } from './landscape.ts';

const share = {
	name: 'share',
	dir: 'rtl',
	safe: { left: 62, right: 62, bottom: 20 },
	content: { left: 331, right: 62, bottom: 24 },
	scrolls: 0
};

test('a window clear of the camera and the home bar has no faults, also exactly at the edge', () => {
	expect(sideFaults(share)).toEqual([]);
	expect(sideFaults({ ...share, content: { ...share.content, bottom: 20 } })).toEqual([]);
});

test('content under the camera or the home bar is a fault', () => {
	expect(sideFaults({ ...share, content: { ...share.content, right: 16 } })).toEqual([
		'the window share (rtl) has content 16 px from the right edge, inside the 62 px the phone keeps for itself'
	]);
	expect(sideFaults({ ...share, content: { left: 16, right: 331, bottom: 8 } })).toHaveLength(2);
});

test('a window that scrolls may continue below the screen, but not under the camera', () => {
	const long = { ...share, content: { left: 331, right: 62, bottom: -400 }, scrolls: 424 };
	expect(sideFaults(long)).toEqual([]);
	expect(sideFaults({ ...long, content: { ...long.content, right: 16 } })).toHaveLength(1);
});

test('a phone without a safe area proves nothing, so it is a fault', () => {
	expect(sideFaults({ ...share, safe: { left: 0, right: 0, bottom: 0 } })).toHaveLength(1);
});
