import { expect, test } from 'vitest';
import { en, he } from './later-strings.ts';
import { en as enScore, he as heScore, inOneLine } from './strings.ts';

test('the share text and picture show the same figures as the score', () => {
	expect(inOneLine(heScore.score_cells(96.39, 13.07, 30, 2474))).toBe(
		'96.3 ק״מ, 13% מהעיר, 30 מתוך 2,474 רחובות'
	);
	expect(he.share_text(96.39, 13.07, 30, 'https://example.com')).toBe(
		'מצאתי 30 רחובות בתל אביב-יפו, 96.3 ק״מ (13% מהעיר). כמה אתם מכירים? https://example.com'
	);
	expect(he.share_picture(96.39, 13.07, 30)).toEqual({
		count: '30',
		unit: 'רחובות',
		km: '96.3 ק״מ',
		percent: '13% מהעיר'
	});
	expect(inOneLine(enScore.score_cells(96.39, 13.07, 30, 2474))).toBe(
		'96.3 km, 13% of the city, 30 of 2,474 streets'
	);
	expect(en.share_text(96.39, 13.07, 30, 'https://example.com')).toBe(
		'I named 30 streets in Tel Aviv-Yafo, 96.3 km (13% of the city). How many do you know? https://example.com'
	);
	expect(en.share_picture(96.39, 13.07, 30)).toEqual({
		count: '30',
		unit: 'streets',
		km: '96.3 km',
		percent: '13% of the city'
	});
});

test('one street is singular in the picture and the share text', () => {
	expect(he.share_picture(0.4, 0.1, 1).unit).toBe('רחוב');
	expect(he.share_text(0.4, 0.1, 1, 'u')).toContain('מצאתי רחוב אחד בתל אביב-יפו');
	expect(en.share_picture(0.4, 0.1, 1).unit).toBe('street');
	expect(en.share_text(0.4, 0.1, 1, 'u')).toContain('I named 1 street in');
});

test('the picture and the share text say a hard-mode run was hard mode', () => {
	expect(he.share_picture(96.39, 13.07, 30, true).unit).toBe('רחובות במצב קשה');
	expect(he.share_text(96.39, 13.07, 30, 'u', true)).toContain(
		'מצאתי 30 רחובות בתל אביב-יפו במצב קשה, 96.3 ק״מ'
	);
	expect(en.share_picture(96.39, 13.07, 1, true).unit).toBe('street in hard mode');
	expect(en.share_text(96.39, 13.07, 30, 'u', true)).toContain(
		'I named 30 streets in Tel Aviv-Yafo in hard mode, 96.3 km'
	);
});

test('the share text counts the beaches once one is named', () => {
	expect(he.share_text(96.39, 13.07, 30, 'u', false, 3)).toContain(
		'מצאתי 30 רחובות ו-3 מקומות בחוף בתל אביב-יפו, 96.3 ק״מ'
	);
	expect(he.share_text(96.39, 13.07, 30, 'u', true, 1)).toContain(
		'מצאתי 30 רחובות ומקום אחד בחוף בתל אביב-יפו במצב קשה'
	);
	expect(en.share_text(96.39, 13.07, 30, 'u', false, 3)).toContain(
		'I named 30 streets and 3 shore places in Tel Aviv-Yafo, 96.3 km'
	);
	expect(en.share_text(96.39, 13.07, 1, 'u', false, 1)).toContain('1 street and 1 shore place in');
	expect(en.share_text(96.39, 13.07, 30, 'u')).not.toContain('shore');
});

test('the picture counts the beaches in one line', () => {
	expect(he.share_beaches(3, 27)).toBe('קו החוף: 3 מתוך 27');
	expect(en.share_beaches(3, 27)).toBe('Shore: 3 of 27');
});
