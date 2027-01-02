import { test } from '@playwright/test';
import { libraryGuesses } from './library-guesses.ts';
import { http2Guesses } from './start-up.ts';
import { verdict } from './verdict.ts';

test('guesses typed before and after the shapes, two builds in turn, slow 4G, slow processor', async ({
	playwright
}, testInfo) => {
	test.setTimeout(240_000);
	const rows = await http2Guesses(playwright.chromium, testInfo);
	await verdict('Guess typed at a fixed moment, slow 4G, slow processor, two builds in turn', rows);
});

test.only('guesses typed while the map library starts, slow 4G, slow processor', async ({
	playwright
}, testInfo) => {
	test.setTimeout(250_000);
	const rows = await libraryGuesses(playwright.chromium, testInfo);
	await verdict('Guess typed while the map library starts, slow 4G, slow processor', rows);
});
