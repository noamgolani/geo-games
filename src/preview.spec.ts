import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

test('the link preview picture is a PNG of 1200 by 630 under 300 kB, as its tags say', () => {
	const picture = readFileSync('static/preview.png');
	expect(picture.toString('latin1', 1, 4)).toBe('PNG');
	expect([picture.readUInt32BE(16), picture.readUInt32BE(20)]).toEqual([1200, 630]);
	expect(picture.length).toBeLessThan(300_000);
});
