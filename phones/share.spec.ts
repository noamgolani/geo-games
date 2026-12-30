import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { measured } from './share.ts';
import { shareFaults } from './verdict.ts';

const real = readFileSync('e2e/share-plate.spec.ts-snapshots/share-picture-three-linux.png');

test('a real share picture has no faults', () => {
	expect(shareFaults(measured('image/png', real))).toEqual([]);
});

test('an empty file, another type and a picture that weighs too little are faults', () => {
	expect(shareFaults(measured('image/webp', Buffer.alloc(0)))).toEqual([
		'the share picture is not a PNG file, but "image/webp"',
		'the share picture is 0 by 0 px, not 1080 by 1350',
		'the share picture is only 0 bytes, so it is empty or half drawn'
	]);
	expect(shareFaults(measured('image/png', real.subarray(0, 9000)))).toEqual([
		'the share picture is only 9000 bytes, so it is empty or half drawn'
	]);
});
