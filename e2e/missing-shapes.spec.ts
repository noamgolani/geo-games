import { expect, type Page, test } from '@playwright/test';
import { areasReady, awake, camera, lookAt, redrawn, settled, stampsOn } from './map';
import { openWith, streetsOf } from './neighbourhoods';

const maozAviv = 16;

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

test('the shore row says so when the shapes did not load, and works once they do', async ({
	page
}) => {
	let missing = true;
	await page.route('**/areas.*.json', (route) => (missing ? route.abort() : route.continue()));
	await openWith(page, streetsOf([maozAviv]));
	const shoreRow = page.getByRole('dialog').getByRole('button', { name: /^קו החוף/u });
	const line = page.getByText('הטעינה נכשלה. נסו שוב');
	await listButton(page).click();
	await shoreRow.click();
	await expect(page.getByRole('dialog')).toBeHidden();
	await expect(line).toBeVisible();
	missing = false;
	const arrived = page.waitForResponse('**/areas.*.json');
	await listButton(page).click();
	await (await arrived).finished();
	await lookAt(page, [34.8106, 32.1068, 34.8169, 32.1138]);
	const { zoom } = await settled(page);
	await shoreRow.click();
	await expect.poll(async () => (await camera(page)).zoom).toBeLessThan(zoom - 1);
});
