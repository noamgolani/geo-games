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

test('one street is singular and more are plural, in both languages', () => {
	expect(he.share_text(0.5, 0.1, 1, 'https://example.com')).toBe(
		'מצאתי 1 רחוב בתל אביב-יפו, 0.5 ק״מ (0.1% מהעיר). כמה אתם מכירים? https://example.com'
	);
	expect(en.share_text(0.5, 0.1, 1, 'https://example.com')).toBe(
		'I named 1 street in Tel Aviv-Yafo, 0.5 km (0.1% of the city). How many do you know? https://example.com'
	);
	expect(he.share_picture(0.5, 0.1, 1)[0]).toBe('1 רחוב');
	expect(en.share_picture(0.5, 0.1, 1)[0]).toBe('1 street');
	expect(he.share_picture(0.5, 0.1, 2)[0]).toBe('2 רחובות');
	expect(en.share_picture(0.5, 0.1, 2)[0]).toBe('2 streets');
	expect(he.reveal_body(1)).toBe('המשחק ייגמר, והתוצאה תישאר 1 רחוב.');
	expect(en.reveal_body(1)).toBe('This ends your game at 1 street.');
	expect(he.reveal_body(0)).toBe('המשחק ייגמר, והתוצאה תישאר 0 רחובות.');
	expect(en.reveal_body(0)).toBe('This ends your game at 0 streets.');
	expect(en.score(0.5, 0.1, 1, 2474)).toBe('0.5 km, 0.1% of the city, 1 of 2,474 streets');
});
