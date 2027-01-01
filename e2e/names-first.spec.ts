import { readFileSync } from 'node:fs';
import { setTimeout as wait } from 'node:timers/promises';
import { expect, type Page, test } from '@playwright/test';
import type { GeoJSONSource, Map } from 'maplibre-gl';
import { matcher, newProgress } from '../src/lib/engine';
import { linkOf } from '../src/lib/run-link';
import { unpack } from '../src/lib/streets';
import { build, listening } from './server';

const streets = unpack(JSON.parse(readFileSync('static/streets.json', 'utf8')));
const codeOf = (name: string) => streets.streets.find(({ he }) => he === name)?.code ?? 0;
const dizengoff = codeOf('דיזנגוף');

const waiting = 'עדיין טוענים. תכף נבדוק את השם.';
const apart = 'השם נכון, אבל הרחוב עוד לא נוגע';
const oneStreet = '3 ק״מ, 0.4% מהעיר, 1 מתוך 2,445 רחובות';

const namesOnly = async (port: number, pageAfter = 0) => {
	const rest = Promise.withResolvers<void>();
	let asked = 0;
	const { server, home } = await listening(port, async (path) => {
		if (path === '/') await wait(pageAfter);
		const found = await build(path);
		if (!path.includes('/assets/streets.')) return found;
		asked += 1;
		if (asked > 1) return found;
		const file = await found.bytes();
		const end = Buffer.from(file).indexOf('"points":');
		const body = new ReadableStream({
			async start(controller) {
				controller.enqueue(file.subarray(0, end));
				try {
					await rest.promise;
					controller.enqueue(file.subarray(end));
					controller.close();
				} catch (error) {
					controller.error(error);
				}
			}
		});
		return new Response(body, found);
	});
	return { server, home, arrive: rest.resolve, cut: () => rest.reject(new Error('cut')) };
};

const mode = (page: Page) => page.getByRole('checkbox');
const score = (page: Page) => page.getByRole('status');

const type = async (page: Page, name: string) => {
	await page.getByRole('textbox').fill(name);
	await page.getByRole('textbox').press('Enter');
};

const waitingLinesAt320 = async (page: Page) => {
	await page.setViewportSize({ width: 320, height: 568 });
	return page.locator('.strip p').evaluate((line) => {
		const text = document.createRange();
		text.selectNodeContents(line);
		return new Set([...text.getClientRects()].map(({ bottom }) => Math.round(bottom))).size;
	});
};

const drawn = (page: Page) =>
	expect(page.locator('.map')).toHaveAttribute('aria-busy', 'false', { timeout: 15_000 });

const inInk = (page: Page) =>
	page.locator('.map').evaluate(async (element) => {
		const { map } = element as HTMLElement & { map: Map };
		const data = await map.getSource<GeoJSONSource>('named')?.getData();
		return data?.type === 'FeatureCollection' ? data.features.length : 0;
	});

const libraries = (page: Page) =>
	page.evaluate(
		() =>
			performance
				.getEntriesByType('resource')
				.filter((entry) => entry instanceof PerformanceResourceTiming)
				.filter(
					({ name, decodedBodySize }) => name.includes('/chunks/') && decodedBodySize > 500_000
				).length
	);

const keep = (page: Page, hard: boolean) =>
	page.addInitScript(
		([run, isHard]) => {
			if (sessionStorage.getItem('kept')) return;
			sessionStorage.setItem('kept', 'yes');
			localStorage.setItem(isHard ? 'geo-games:hard-progress' : 'geo-games:progress', run);
			if (isHard) localStorage.setItem('mode', 'hard');
		},
		[JSON.stringify({ named: [dizengoff], beaches: [] }), hard] as const
	);

for (const [port, connection, pageAfter, early] of [
	[4194, 'slow', 600, 1],
	[4195, 'quick', 0, 0]
] as const)
	test(`on a ${connection} connection the map library is asked for ${early} times before the shapes, and once in all`, async ({
		page
	}) => {
		const { server, home, arrive } = await namesOnly(port, pageAfter);
		await page.goto(home, { waitUntil: 'commit' });
		await expect(mode(page)).toBeEnabled();
		await page.waitForTimeout(1000);
		expect(await libraries(page)).toBe(early);
		await expect(page.locator('.map')).toHaveCount(0);
		arrive();
		await drawn(page);
		expect(await libraries(page)).toBe(1);
		server.close();
	});

test('a guess is scored before the shapes arrive, and its street is drawn when they do', async ({
	page
}) => {
	const { server, home, arrive } = await namesOnly(4185);
	await page.goto(home, { waitUntil: 'commit' });
	await expect(mode(page)).toBeEnabled();
	await type(page, 'דיזנגוף');
	await expect(score(page)).toHaveText(oneStreet);
	await expect(page.locator('.map')).toHaveCount(0);
	await expect(page.getByRole('button', { name: 'שיתוף' })).toBeDisabled();
	arrive();
	await drawn(page);
	await expect(score(page)).toHaveText(oneStreet);
	await expect.poll(() => inInk(page)).toBeGreaterThan(0);
	await expect(page.getByRole('button', { name: 'שיתוף' })).toBeEnabled();
	server.close();
});

test('a guess scored before the shapes survives a file that is cut', async ({ page }) => {
	const { server, home, cut } = await namesOnly(4186);
	await page.goto(home, { waitUntil: 'commit' });
	await expect(mode(page)).toBeEnabled();
	await type(page, 'דיזנגוף');
	await expect(score(page)).toHaveText(oneStreet);
	cut();
	await drawn(page);
	await expect(score(page)).toHaveText(oneStreet);
	await expect.poll(() => inInk(page)).toBeGreaterThan(0);
	server.close();
});

test('hard mode switched on before the shapes waits with a guess and then judges it', async ({
	page
}) => {
	const { server, home, arrive } = await namesOnly(4187);
	await keep(page, false);
	await page.goto(home, { waitUntil: 'commit' });
	await expect(score(page)).toHaveText(oneStreet);
	await mode(page).check();
	await type(page, 'דיזנגוף');
	const line = page.locator('.strip p');
	await expect(line).toHaveText(waiting);
	await expect(line).toHaveAttribute('aria-live', 'polite');
	expect(await waitingLinesAt320(page)).toBe(1);
	await expect(score(page)).toContainText(' 0 מתוך ');
	await page.getByRole('textbox').fill('דיזנגו');
	await expect(page.getByText(waiting)).toHaveCount(0);
	await type(page, 'דיזנגוף');
	await expect(line).toHaveText(waiting);
	arrive();
	await expect(score(page)).toHaveText(oneStreet);
	await expect(page.getByText(waiting)).toHaveCount(0);
	server.close();
});

for (const [port, name, named] of [
	[4188, 'אלנבי', 1],
	[4189, 'פרישמן', 2]
] as const)
	test(`a saved hard run loaded before the shapes judges ${name} only when they arrive`, async ({
		page
	}) => {
		const { server, home, arrive } = await namesOnly(port);
		await keep(page, true);
		await page.goto(home, { waitUntil: 'commit' });
		await expect(mode(page)).toBeChecked();
		await expect(score(page)).toHaveText(oneStreet);
		await type(page, name);
		await expect(page.getByText(waiting)).toBeVisible();
		await expect(page.getByText(apart)).toHaveCount(0);
		arrive();
		await expect(page.getByText(waiting)).toHaveCount(0);
		await expect(page.getByText(apart)).toHaveCount(named === 1 ? 1 : 0);
		await expect(score(page)).toContainText(` ${named} מתוך `);
		server.close();
	});

test('a hard mode link waits for the shapes and then opens its run', async ({ page }) => {
	const { server, home, arrive } = await namesOnly(4191);
	const link = linkOf(matcher(streets), { ...newProgress(true), named: [dizengoff] });
	await page.goto(`${home}${link}`, { waitUntil: 'commit' });
	await expect(mode(page)).toBeEnabled();
	await expect(mode(page)).not.toBeChecked();
	await expect(page.locator('.strip p')).toHaveText('');
	arrive();
	await expect(page.getByText('המשחק מהקישור נטען')).toBeVisible();
	await expect(mode(page)).toBeChecked();
	await expect(score(page)).toHaveText(oneStreet);
	server.close();
});

test.describe('in English', () => {
	test.use({ locale: 'en-US' });

	test('the waiting line has English words', async ({ page }) => {
		const { server, home, arrive } = await namesOnly(4192);
		await page.goto(home, { waitUntil: 'commit' });
		await mode(page).check();
		await type(page, 'dizengoff');
		await expect(page.getByText("Still loading. We'll check soon.")).toBeVisible();
		expect(await waitingLinesAt320(page)).toBe(1);
		arrive();
		await expect(score(page)).toContainText(' 1 of ');
		server.close();
	});
});
