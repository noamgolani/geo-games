import { expect, test, type Page } from '@playwright/test';

const mapDrawn = (page: Page) =>
	expect(page.locator('.map')).toHaveAttribute('aria-busy', 'false', { timeout: 15_000 });

const countLoads = (page: Page) => {
	const loads: string[] = [];
	page.on('request', (request) => {
		if (request.isNavigationRequest()) loads.push(request.url());
	});
	return loads;
};

test('the page keeps its styles when no stylesheet can be loaded', async ({ page }) => {
	const asked: string[] = [];
	await page.route('**/*.css', (route) => {
		asked.push(route.request().url());
		return route.abort();
	});
	await page.goto('/');
	await mapDrawn(page);
	await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(235, 228, 211)');
	expect(asked).toEqual([]);
});

test('a start script that fails once is loaded again without the player', async ({ page }) => {
	const loads = countLoads(page);
	await page.route('**/entry/start.*.js', (route) =>
		loads.length === 1 && route.request().resourceType() !== 'fetch'
			? route.abort()
			: route.continue()
	);
	await page.goto('/');
	await mapDrawn(page);
	expect(loads).toHaveLength(2);
	await expect(page.getByRole('alert')).toBeHidden();
});

test('a start script that keeps failing reloads the page once and then says so', async ({
	page
}) => {
	const loads = countLoads(page);
	await page.route('**/entry/start.*.js', (route) =>
		route.request().resourceType() === 'fetch' ? route.continue() : route.abort()
	);
	await page.goto('/');
	const notice = page.getByRole('alert');
	await expect(notice).toContainText('המשחק לא נטען', { timeout: 15_000 });
	expect(loads).toHaveLength(2);
	await page.evaluate(() => document.fonts.ready);
	await expect(page).toHaveScreenshot('not-loaded.png');
	await page.unroute('**/entry/start.*.js');
	await notice.getByRole('button', { name: 'לטעון שוב' }).click();
	await mapDrawn(page);
	expect(loads).toHaveLength(3);
});
