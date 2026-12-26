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

const frishman = { code: 10, he: 'פרישמן', en: 'Frishman' };

test('a beach reads as a beach, with the count of beaches only when no street is new', () => {
	expect(`${he.found(0, 1.1)}${he.also_beach}${he.beach(frishman)}`).toBe(
		' · 1.1 ק״מ · וגם חוף פרישמן'
	);
	expect(`${en.found(0, 1.1)}${en.also_beach}${en.beach(frishman)}`).toBe(
		' · 1.1 km · and Frishman beach'
	);
	expect(`${he.beach(frishman)}${he.found_beach(0, 3, 13)}`).toBe('חוף פרישמן · חופים 3/13');
	expect(`${en.beach(frishman)}${en.found_beach(0, 3, 13)}`).toBe(
		'Frishman beach · beaches 3 of 13'
	);
	expect(`${he.beach(frishman)}${he.beach_apart(0)}`).toBe('חוף פרישמן · הרחוב עוד לא נוגע');
	expect(`${en.beach(frishman)}${en.beach_apart(0)}`).toBe(
		'Frishman beach · the street does not touch yet'
	);
});

test('two beaches named at once read as one and one more', () => {
	expect(he.found_beach(1, 2, 13)).toBe(' ועוד 1 · חופים 2/13');
	expect(en.found_beach(1, 2, 13)).toBe(' and 1 more · beaches 2 of 13');
});

test('a neighbourhood reads its streets, and many completed at once read as one number', () => {
	expect(he.reached_streets(14, 22)).toBe('14 מתוך 22 רחובות');
	expect(en.reached_streets(14, 22)).toBe('14 of 22 streets');
	expect(he.all_streets(22)).toBe('כל 22 הרחובות נמצאו');
	expect(en.all_streets(22)).toBe('All 22 streets named');
	expect(he.neighbourhoods_complete(17)).toBe('17 שכונות הושלמו');
	expect(en.neighbourhoods_complete(17)).toBe('17 neighbourhoods complete');
});
