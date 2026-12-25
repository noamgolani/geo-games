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

test('the question before a reveal reads one street as singular', () => {
	expect(he.reveal_body(1)).toBe('המשחק ייגמר, והתוצאה תישאר רחוב אחד.');
	expect(he.reveal_body(2)).toBe('המשחק ייגמר, והתוצאה תישאר 2 רחובות.');
	expect(en.reveal_body(1)).toBe('This ends your game at 1 street.');
});

test('the line under the box gives a street the same kilometres as the score', () => {
	expect(he.found(0, 0.17)).toBe(' · 0.1 ק״מ');
	expect(he.score(0.17, 0, 1, 15)).toContain('0.1 ק״מ');
	expect(en.found(0, 0.17)).toBe(' · 0.1 km');
	expect(en.found(2, 3.48)).toBe(' and 2 more · 3.4 km');
	expect(he.found(2, 3.48)).toBe(' ועוד 2 · 3.4 ק״מ');
});

test('a street shorter than 100 m still reads more than zero', () => {
	expect(en.found(0, 0.04)).toBe(' · 0.04 km');
});
