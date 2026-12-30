import { expect, test } from '@playwright/test';

test('the page loads, draws the map, takes a guess and shares with no console errors', async ({
	page
}) => {
	const errors: string[] = [];
	page.on('console', (message) => {
		if (message.type() === 'error') errors.push(message.text());
	});
	page.on('pageerror', (error) => errors.push(error.message));
	await page.goto('/');
	await expect(page.locator('meta[http-equiv="content-security-policy"]')).toHaveAttribute(
		'content',
		/default-src 'self'/u
	);
	await expect(page.locator('canvas.maplibregl-canvas')).toBeVisible();
	const box = page.getByLabel('שם רחוב');
	await box.fill('דיזנגוף');
	await box.press('Enter');
	await expect(page.getByRole('status')).toHaveText('3 ק״מ, 0.4% מהעיר, 1 מתוך 2,445 רחובות');
	await expect(page.locator('.map')).toHaveAttribute('aria-busy', 'false', { timeout: 15_000 });
	await page.getByRole('button', { name: 'שיתוף' }).click();
	await expect(page.getByRole('dialog').getByRole('img')).toHaveJSProperty('complete', true);
	expect(errors).toEqual([]);
});

test('the visit counter may load from its own address and versions of it, and nothing else on that host', async ({
	page
}) => {
	await page.route('https://static.cloudflareinsights.com/**', (route) =>
		route.fulfill({ contentType: 'text/javascript', body: '' })
	);
	await page.goto('/');
	const loads = (path: string) =>
		page.evaluate(
			(src) =>
				new Promise<boolean>((done) => {
					const script = document.createElement('script');
					script.src = src;
					script.addEventListener('load', () => {
						done(true);
					});
					script.addEventListener('error', () => {
						done(false);
					});
					document.body.append(script);
				}),
			`https://static.cloudflareinsights.com${path}`
		);
	expect(await loads('/beacon.min.js')).toBe(true);
	expect(await loads('/beacon.min.js/vce701823e78c4301a35b7e07294d87301792088814092')).toBe(true);
	expect(await loads('/other.js')).toBe(false);
	expect(await loads('/beacon.min.json')).toBe(false);
});
