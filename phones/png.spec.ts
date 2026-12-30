import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { changedShare, measured, PNG } from './png.ts';
import { shareFaults } from './verdict.ts';

const real = readFileSync('e2e/share-plate.spec.ts-snapshots/share-picture-three-linux.png');

const wiped = (from: number, to: number) => {
	const pixels = PNG.sync.read(real);
	pixels.data.fill(255, from * pixels.width * 4, to * pixels.width * 4);
	return PNG.sync.write(pixels);
};

test('a real share picture has no faults, and its text is counted', () => {
	const file = measured('image/png', real);
	expect(file.text).toEqual({ title: 2576, distance: 1856, word: 712 });
	expect(shareFaults(file)).toEqual([]);
});

test('a picture whose text is not drawn is a fault, however much the file weighs', () => {
	expect(shareFaults(measured('image/png', wiped(1090, 1310)))).toEqual([
		'the title is missing from the share picture (0 dark pixels)',
		'the distance is missing from the share picture (0 dark pixels)',
		'the word under the count is missing from the share picture (0 dark pixels)'
	]);
});

test('another type, another size and a blank picture are faults', () => {
	const blank = PNG.sync.write({ width: 2, height: 2, data: Buffer.alloc(16, 255) });
	expect(shareFaults(measured('image/webp', blank)).slice(0, 3)).toEqual([
		'the share picture is "image/webp", not a PNG file',
		'the share picture is 2 by 2 px, not 1080 by 1350',
		`the share picture is only ${blank.length} bytes, so it is empty`
	]);
});

test('the changed part of the screen is told from two pictures of it', () => {
	expect(changedShare(real, real)).toBe(0);
	expect(changedShare(real, wiped(0, 675))).toBeGreaterThan(0.45);
});
