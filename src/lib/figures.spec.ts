import { expect, test } from 'vitest';
import sample from './sample-streets.json';
import { score } from './engine.ts';
import { figures } from './figures.ts';
import type { StreetFile } from './streets.ts';
import { en, he } from './strings.ts';

const file = sample as StreetFile;
const shown = figures(score(file, { named: [101] }));

test('the score is rounded down to one decimal and grouped', () => {
	expect(figures({ km: 105.87, percent: 13.99, named: 30, total: 2474 })).toEqual({
		km: '105.8',
		percent: '13.9',
		named: '30',
		total: '2,474'
	});
});

test('the screen, the share text and the picture use the same figures', () => {
	expect(he.score(shown)).toBe('2.3 ק״מ, 22.1% מהעיר, 1 מתוך 5 רחובות');
	expect(he.share_text(shown, 'https://example.com')).toBe(
		'מצאתי 1 רחובות בתל אביב-יפו, 2.3 ק״מ (22.1% מהעיר). כמה אתם מכירים? https://example.com'
	);
	expect(he.share_picture(shown)).toEqual(['1 רחובות', '2.3 ק״מ · 22.1% מהעיר']);
	expect(en.score(shown)).toBe('2.3 km, 22.1% of the city, 1 of 5 streets');
	expect(en.share_text(shown, 'https://example.com')).toBe(
		'I named 1 streets in Tel Aviv-Yafo, 2.3 km (22.1% of the city). How many do you know? https://example.com'
	);
	expect(en.share_picture(shown)).toEqual(['1 streets', '2.3 km · 22.1% of the city']);
});
