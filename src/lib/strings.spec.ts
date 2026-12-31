import { expect, test } from 'vitest';
import { en, he, inOneLine } from './strings.ts';

test('the score reads the same figures in both languages, rounded down to one decimal', () => {
	expect(inOneLine(he.score_cells(2.39, 99.99, 1234, 2474))).toBe(
		'2.3 ק״מ, 99.9% מהעיר, 1,234 מתוך 2,474 רחובות'
	);
	expect(inOneLine(en.score_cells(2.39, 99.99, 1234, 2474))).toBe(
		'2.3 km, 99.9% of the city, 1,234 of 2,474 streets'
	);
	expect(inOneLine(en.score_cells(0, 0, 0, 2474))).toBe('0 km, 0% of the city, 0 of 2,474 streets');
	expect(inOneLine(he.score_cells(0.04, 0.04, 1, 2474))).toBe(
		'0.04 ק״מ, 0.04% מהעיר, 1 מתוך 2,474 רחובות'
	);
});

test('the line under the box gives a street the same kilometres as the score', () => {
	expect(he.found(0, 0.17)).toBe(' · 0.1 ק״מ');
	expect(inOneLine(he.score_cells(0.17, 0, 1, 15))).toContain('0.1 ק״מ');
	expect(en.found(0, 0.17)).toBe(' · 0.1 km');
	expect(en.found(2, 3.48)).toBe(' and 2 more · 3.4 km');
	expect(he.found(2, 3.48)).toBe(' ועוד 2 · 3.4 ק״מ');
});

test('the English title keeps a full space before Aviv, which the title font would tighten', () => {
	expect(en.title).toBe('Tel\u{A0}Aviv by heart');
});

test('a street shorter than 100 m still reads more than zero', () => {
	expect(en.found(0, 0.04)).toBe(' · 0.04 km');
});

const frishman = { code: 10, he: 'פרישמן', en: 'Frishman', other: [], shore: false };

test('a beach reads as a beach, with the count of beaches only when no street is new', () => {
	expect(`${he.found(0, 1.1)}${he.also_beach}${he.beach(frishman)}`).toBe(
		' · 1.1 ק״מ · וגם חוף פרישמן'
	);
	expect(`${en.found(0, 1.1)}${en.also_beach}${en.beach(frishman)}`).toBe(
		' · 1.1 km · and Frishman beach'
	);
	expect(`${he.beach(frishman)}${he.found_beach(0, 3, 27)}`).toBe('חוף פרישמן · קו החוף 3/27');
	expect(`${en.beach(frishman)}${en.found_beach(0, 3, 27)}`).toBe('Frishman beach · shore 3 of 27');
	expect(`${he.beach(frishman)}${he.beach_apart(0)}`).toBe('חוף פרישמן · הרחוב עוד לא נוגע');
	expect(`${en.beach(frishman)}${en.beach_apart(0)}`).toBe(
		'Frishman beach · street not touching yet'
	);
});

test('a port reads by its plain name, and after its street says it is the one on the shore, never a beach', () => {
	const port = { code: 24, he: 'נמל תל אביב', en: 'Tel Aviv Port', other: [], shore: true };
	expect(`${he.beach(port)}${he.found_beach(0, 3, 27)}`).toBe('נמל תל אביב · קו החוף 3/27');
	expect(`${en.beach(port)}${en.found_beach(0, 3, 27)}`).toBe('Tel Aviv Port · shore 3 of 27');
	expect(`${he.also_beach}${he.beach(port, true)}`).toBe(' · וגם נמל תל אביב על קו החוף');
	expect(`${en.also_beach}${en.beach(port, true)}`).toBe(' · and Tel Aviv Port on the shore');
	expect(he.beach(frishman, true)).toBe('חוף פרישמן');
});

test('two beaches named at once read as one and one more', () => {
	expect(he.found_beach(1, 2, 27)).toBe(' ועוד 1 · קו החוף 2/27');
	expect(en.found_beach(1, 2, 27)).toBe(' and 1 more · shore 2 of 27');
});

test('a neighbourhood reads its streets, and many completed at once read as one number', () => {
	expect(he.reached_streets(14, 22)).toBe('14 מתוך 22 רחובות');
	expect(en.reached_streets(14, 22)).toBe('14 of 22 streets');
	expect(he.all_streets(22)).toBe('כל 22 השמות נמצאו');
	expect(en.all_streets(22)).toBe('All 22 names found');
	expect(he.neighbourhoods_complete(17)).toBe('17 שכונות הושלמו');
	expect(en.neighbourhoods_complete(17)).toBe('17 neighbourhoods complete');
});
