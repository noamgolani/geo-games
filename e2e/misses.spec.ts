import { expect, test } from '@playwright/test';
import { settled } from './play.ts';

test('with counting switched off, a failed guess on rehov.app sends nothing and shows no note', async ({
	page,
	baseURL
}) => {
	const asked: string[] = [];
	page.on('request', (request) => asked.push(new URL(request.url()).pathname));
	await page.addInitScript(() => {
		navigator.sendBeacon = (url) => {
			document.documentElement.dataset.beacon = String(url);
			return true;
		};
	});
	await page.route('https://rehov.app/**', async (route) => {
		const { pathname } = new URL(route.request().url());
		await route.fulfill({ response: await route.fetch({ url: `${baseURL}${pathname}` }) });
	});
	await page.goto('https://rehov.app/');
	await settled(page);
	await page.getByRole('textbox').fill('אין רחוב כזה');
	await page.getByRole('textbox').press('Enter');
	await expect(page.locator('form.missed')).toBeVisible();
	await expect(page.locator('.note p')).toHaveCount(1);
	await page.evaluate(async () => {
		await new Promise((done) => {
			requestIdleCallback(done);
		});
		Object.defineProperty(document, 'visibilityState', { value: 'hidden' });
		document.dispatchEvent(new Event('visibilitychange'));
	});
	expect(asked).toContainEqual(expect.stringContaining('/streets.'));
	expect(asked).not.toContain('/api/misses');
	await expect(page.locator('html[data-beacon]')).toHaveCount(0);
});
