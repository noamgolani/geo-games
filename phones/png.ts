import { createRequire } from 'node:module';
import type { Shared } from './verdict.ts';

type Pixels = { width: number; height: number; data: Buffer };

export const {
	PNG
}: {
	PNG: { sync: { read: (png: Buffer) => Pixels; write: (pixels: Pixels) => Buffer } };
} = createRequire(import.meta.url)('playwright-core/lib/utilsBundle');

const darkIn = (
	{ width, data }: Pixels,
	[left, right, top, bottom]: [number, number, number, number]
) => {
	let dark = 0;
	for (let y = top; y < bottom; y += 1)
		for (let x = left; x < right; x += 1) if ((data[(y * width + x) * 4] ?? 255) < 128) dark += 1;
	return dark;
};

export const measured = (type: string, png: Buffer): Shared => {
	const pixels = PNG.sync.read(png);
	return {
		type,
		bytes: png.length,
		width: pixels.width,
		height: pixels.height,
		text: {
			title: darkIn(pixels, [60, 612, 1100, 1172]),
			distance: darkIn(pixels, [60, 612, 1180, 1240]),
			word: darkIn(pixels, [640, 1040, 1240, 1300])
		}
	};
};

export const changedShare = (before: Buffer, after: Buffer) => {
	const [one, other] = [PNG.sync.read(before).data, PNG.sync.read(after).data];
	let changed = 0;
	for (let at = 0; at < one.length; at += 4)
		if (Math.abs((one[at] ?? 0) - (other[at] ?? 0)) > 3) changed += 1;
	return changed / (one.length / 4);
};
