import { test } from '@playwright/test';
import { http2Guesses } from './start-up.ts';
import { verdict } from './verdict.ts';

test.only('guesses typed before and after the shapes, two builds in turn, slow 4G, slow processor', async ({
	playwright
}, testInfo) => {
	test.setTimeout(240_000);
	const rows = await http2Guesses(playwright.chromium, testInfo);
	await verdict('Guess typed at a fixed moment, slow 4G, slow processor, two builds in turn', rows);
});
