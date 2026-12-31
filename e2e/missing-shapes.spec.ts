import { expect, type Page, test } from '@playwright/test';
import {
	areasReady,
	awake,
	camera,
	landmarkNames,
	lookAt,
	redrawn,
	settled,
	stampsOn
} from './map';
import { openWith, streetsOf } from './neighbourhoods';

const maozAviv = 16;
const kikarHaMedina = 34;

const listButton = (page: Page) => page.getByRole('button', { name: 'שכונות וקו החוף' });

test('the colours that did not load arrive when the connection is back', async ({ page }) => {
	let missing = true;
	await page.route('**/areas.*.json', (route) => (missing ? route.abort() : route.continue()));
	const failed = page.waitForEvent('requestfailed', (request) => request.url().includes('/areas.'));
	await openWith(page, streetsOf([maozAviv]));
	await failed;
	await expect(listButton(page)).toBeVisible();
	await redrawn(page);
	expect(await stampsOn(page)).toEqual([]);
	missing = false;
	await page.evaluate(() => dispatchEvent(new Event('online')));
	await areasReady(page);
	await expect.poll(() => awake(page, [maozAviv])).toEqual([maozAviv]);
});

test('the square keeps its own name until the name of its neighbourhood is drawn', async ({
	page
}) => {
	let missing = true;
	await page.route('**/areas.*.json', (route) => (missing ? route.abort() : route.continue()));
	await openWith(page, streetsOf([kikarHaMedina]));
	await lookAt(page, [34.781, 32.0785, 34.799, 32.0965]);
	await expect.poll(() => landmarkNames(page)).toContain('כיכר המדינה');
	missing = false;
	await page.evaluate(() => dispatchEvent(new Event('online')));
	await areasReady(page);
	await expect.poll(() => landmarkNames(page)).not.toContain('כיכר המדינה');
	await expect.poll(() => stampsOn(page)).toContain('כיכר המדינה');
});

test('the shore row says so when the shapes did not load, and works once they do', async ({
	page
}) => {
	let missing = true;
	const held = Promise.withResolvers<void>();
	await page.route('**/areas.*.json', async (route) => {
		if (missing) return route.abort();
		await held.promise;
		return route.continue();
	});
	await openWith(page, streetsOf([maozAviv]));
	const shoreRow = page.getByRole('dialog').getByRole('button', { name: /^קו החוף/u });
	const line = page.getByText('הטעינה נכשלה. נסו שוב');
	await listButton(page).click();
	await shoreRow.click();
	await expect(page.getByRole('dialog')).toBeHidden();
	await expect(line).toBeVisible();
	await expect(line).toHaveCSS('color', 'rgb(29, 28, 25)');
	missing = false;
	const arrived = page.waitForResponse('**/areas.*.json');
	await listButton(page).click();
	await expect(shoreRow).toBeDisabled();
	held.resolve();
	await (await arrived).finished();
	await lookAt(page, [34.8106, 32.1068, 34.8169, 32.1138]);
	const { zoom } = await settled(page);
	await shoreRow.click();
	await expect.poll(async () => (await camera(page)).zoom).toBeLessThan(zoom - 1);
});
