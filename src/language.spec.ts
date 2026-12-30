import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { expect, test } from 'vitest';

const current = readFileSync('src/language.js', 'utf8');

const firstPaint = (languages: string[], stored?: Map<string, string>, script = current) => {
	const document = {
		documentElement: { lang: 'he', dataset: { note: 'open' } },
		body: { dir: 'rtl' }
	};
	const context = { document, navigator: { languages } };
	Object.defineProperty(context, 'localStorage', {
		get: () => {
			if (!stored) throw new Error('storage blocked');
			return { getItem: (key: string) => stored.get(key) ?? null };
		}
	});
	runInNewContext(script, context);
	return [document.documentElement.lang, document.body.dir, document.documentElement.dataset.note];
};

test('a Hebrew browser opens in Hebrew, right to left', () => {
	expect(firstPaint(['he-IL', 'en-US'], new Map())).toEqual(['he', 'rtl', 'open']);
	expect(firstPaint(['he'], new Map())).toEqual(['he', 'rtl', 'open']);
	expect(firstPaint(['iw-IL'], new Map())).toEqual(['he', 'rtl', 'open']);
});

test('any other browser language opens in English, left to right', () => {
	expect(firstPaint(['en-US', 'he'], new Map())).toEqual(['en', 'ltr', 'open']);
	expect(firstPaint(['fr-FR'], new Map())).toEqual(['en', 'ltr', 'open']);
	expect(firstPaint([], new Map())).toEqual(['en', 'ltr', 'open']);
});

test('the first of the browser languages that the game speaks wins', () => {
	expect(firstPaint(['fr-FR', 'HE'], new Map())).toEqual(['he', 'rtl', 'open']);
	expect(firstPaint(['ru', 'en', 'he'], new Map())).toEqual(['en', 'ltr', 'open']);
});

test('a remembered choice beats the browser language', () => {
	expect(firstPaint(['he-IL'], new Map([['language', 'en']]))).toEqual(['en', 'ltr', 'open']);
	expect(firstPaint(['en-US'], new Map([['language', 'he']]))).toEqual(['he', 'rtl', 'open']);
});

test('a stored value other than he or en is ignored', () => {
	for (const value of ['fr', 'EN', ' he', '<b>he</b>', '__proto__', ''])
		expect(firstPaint(['en-US'], new Map([['language', value]]))).toEqual(['en', 'ltr', 'open']);
});

test('blocked storage falls back to the browser language', () => {
	expect(firstPaint(['he-IL'])).toEqual(['he', 'rtl', 'open']);
	expect(firstPaint(['en-US'])).toEqual(['en', 'ltr', 'open']);
});

test('the how to play note stays closed only when storage says dismissed', () => {
	expect(firstPaint(['he'], new Map([['note', 'dismissed']]))).toEqual(['he', 'rtl', 'dismissed']);
	expect(firstPaint(['he'], new Map([['note', 'true']]))).toEqual(['he', 'rtl', 'open']);
	expect(firstPaint(['he'])).toEqual(['he', 'rtl', 'open']);
});

test('a page from before 30 December 2026 that asks for /language.js still gets its language', () => {
	const old = readFileSync('static/language.js', 'utf8');
	expect(firstPaint(['en-US'], new Map(), old)).toEqual(['en', 'ltr', 'open']);
});
