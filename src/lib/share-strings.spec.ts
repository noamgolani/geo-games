import { expect, test } from 'vitest';
import { en, he } from './strings.ts';

test('the share text and picture show the same figures as the score', () => {
	expect(he.score(96.39, 13.07, 30, 2474)).toBe('96.3 ק״מ, 13% מהעיר, 30 מתוך 2,474 רחובות');
	expect(he.share_text(96.39, 13.07, 30, 'https://example.com')).toBe(
		'מצאתי 30 רחובות בתל אביב-יפו, 96.3 ק״מ (13% מהעיר). כמה אתם מכירים? https://example.com'
	);
	expect(he.share_picture(96.39, 13.07, 30)).toEqual(['30 רחובות', '96.3 ק״מ · 13% מהעיר']);
	expect(en.score(96.39, 13.07, 30, 2474)).toBe('96.3 km, 13% of the city, 30 of 2,474 streets');
	expect(en.share_text(96.39, 13.07, 30, 'https://example.com')).toBe(
		'I named 30 streets in Tel Aviv-Yafo, 96.3 km (13% of the city). How many do you know? https://example.com'
	);
	expect(en.share_picture(96.39, 13.07, 30)).toEqual(['30 streets', '96.3 km · 13% of the city']);
});
