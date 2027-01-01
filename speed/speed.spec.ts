import { test } from '@playwright/test';
import { http2Guesses } from './start-up.ts';
import { verdict } from './verdict.ts';

test.only('8 typed guesses over HTTP/2, slow 4G, as on a runner with CPU index 1800', async ({
	playwright
}, testInfo) => {
	test.setTimeout(150_000);
	const rows = await http2Guesses(playwright.chromium, testInfo);
	await verdict('Typed guess over HTTP/2, slow 4G, as on a runner with CPU index 1800', rows);
});
