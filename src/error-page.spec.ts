import { readFileSync } from 'node:fs';
import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import ErrorPage from './routes/+error.svelte';

const lines = (html: string) =>
	Array.from(html.matchAll(/<(?:h1|p)[^>]*>([^%]+?)<\/(?:h1|p)>/gu), ([, words = '']) =>
		words.replaceAll(/<[^>]+>/gu, '')
	);

test('the error page in the game says the same words as the plain one, in Hebrew and in English', () => {
	const plain = lines(readFileSync(new URL('error.html', import.meta.url), 'utf8'));
	expect(plain).toEqual(['משהו השתבש. טענו את הדף מחדש', 'Something went wrong. Reload the page']);
	expect(lines(render(ErrorPage).body)).toEqual(plain);
});
