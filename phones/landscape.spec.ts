import { expect, test } from 'vitest';
import { sideFaults } from './landscape.ts';

const safe = { left: 62, right: 62 };

test('a share window beside the camera has no faults, also exactly at the edge', () => {
	expect(sideFaults({ safe, content: { left: 330, right: 62 } })).toEqual([]);
});

test('content under the camera is a fault on either side', () => {
	expect(sideFaults({ safe, content: { left: 330, right: 16 } })).toEqual([
		'the share window has content 16 px from the right edge, inside the 62 px kept for the camera'
	]);
	expect(sideFaults({ safe, content: { left: 16, right: 330 } })).toHaveLength(1);
});

test('a phone without a safe area proves nothing, so it is a fault', () => {
	expect(
		sideFaults({ safe: { left: 0, right: 0 }, content: { left: 330, right: 16 } })
	).toHaveLength(1);
});
