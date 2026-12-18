import { expect, test, type Page } from '@playwright/test';

const overlay = (page: Page) =>
	page.locator('.map').evaluate((map) => {
		const { left, bottom, width } = map.getBoundingClientRect();
		const cover = document.createElement('div');
		cover.id = 'cover';
		Object.assign(cover.style, {
			position: 'fixed',
			left: `${left}px`,
			top: `${bottom - 80}px`,
			width: `${width}px`,
			height: '80px',
			background: 'white'
		});
		document.body.append(cover);
	});

const releases = [
	['outside the map, over the header', 'header', async () => {}],
	['over an element on top of the map', '#cover', overlay]
] as const;

for (const [where, target, prepare] of releases)
	test(`a drag on the map released ${where} lets the map settle`, async ({ page }) => {
		await page.goto('/');
		const map = page.locator('.map');
		await expect(map).toHaveAttribute('aria-busy', 'false', { timeout: 15_000 });
		await prepare(page);
		const from = await map.boundingBox();
		const to = await page.locator(target).boundingBox();
		if (!from || !to) throw new Error('the map or the release target is not on the page');
		await page.mouse.move(from.x + from.width / 2, from.y + from.height / 3);
		await page.mouse.down();
		await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 12 });
		await expect(map).toHaveAttribute('aria-busy', 'true');
		await page.mouse.up();
		await expect(map).toHaveAttribute('aria-busy', 'false', { timeout: 15_000 });
	});
