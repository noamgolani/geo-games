import { expect, test } from 'vitest';
import { en, he } from './strings.ts';

test('the score reads the same figures in both languages, rounded down to one decimal', () => {
	expect(he.score(2.39, 99.99, 1234, 2474)).toBe('2.3 ק״מ, 99.9% מהעיר, 1,234 מתוך 2,474 רחובות');
	expect(en.score(2.39, 99.99, 1234, 2474)).toBe(
		'2.3 km, 99.9% of the city, 1,234 of 2,474 streets'
	);
	expect(en.score(0, 0, 0, 2474)).toBe('0 km, 0% of the city, 0 of 2,474 streets');
	expect(he.score(0.04, 0.04, 1, 2474)).toBe('0.04 ק״מ, 0.04% מהעיר, 1 מתוך 2,474 רחובות');
});
