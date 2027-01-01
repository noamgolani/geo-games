import { expect, test } from '@playwright/test';
import { countRequests, visits } from '../phones/requests';
import { tellTheCase } from '../phones/worker-held';
import { build, listening } from './server';

for (const [index, visit] of visits.entries())
	test(`the server is asked once for each data file and the worker, which starts after its early download: ${visit}`, async ({
		page
	}) => {
		const { answer, faults } = countRequests(build);
		const { server, home } = await listening(4193 + index, answer);
		await page.goto(`${home}${visit}/`, { waitUntil: 'commit' });
		expect(await faults(visit, 20)).toEqual([]);
		server.close();
	});

const early = ['held: the worker did not start after its early download'];

for (const [index, [which, visit, expected]] of (
	[
		['E', 'held', early],
		['F', 'held', []],
		['G', 'held', []],
		['H', 'during', []],
		['H', 'after', []]
	] as const
).entries())
	test(`case ${which}, ${visit}: Chrome asks once for each data file and the worker`, async ({
		page
	}) => {
		const proof = { folder: `/${which}`, script: tellTheCase(which) };
		const { answer, faults } = countRequests(build, 1000, proof);
		const { server, home } = await listening(4200 + index, answer);
		await page.goto(`${home}${which}/${visit}/`, { waitUntil: 'commit' });
		expect(await faults(visit, 20)).toEqual(expected);
		expect(await page.evaluate(() => window.workerCase)).toBe(which);
		server.close();
	});

test('the map does not wait for the worker file on a second visit, when it is in the cache', async ({
	page
}) => {
	const { answer, faults, seen } = countRequests(build);
	const { server, home } = await listening(4196, answer);
	await page.goto(`${home}after/`, { waitUntil: 'commit' });
	expect(await faults('after', 20)).toEqual([]);
	await page.addInitScript(() => {
		const start = window.Worker;
		window.Worker = class extends start {
			constructor(...settings: ConstructorParameters<typeof Worker>) {
				performance.mark('worker starts');
				super(...settings);
			}
		};
	});
	await page.goto(`${home}after/`);
	await expect(page.locator('.map')).toHaveAttribute('aria-busy', 'false', { timeout: 15_000 });
	const waited = await page.evaluate(() => {
		const files = performance
			.getEntriesByType('resource')
			.filter((entry) => entry instanceof PerformanceResourceTiming);
		const library = files.find(
			({ name, decodedBodySize }) => name.includes('/chunks/') && decodedBodySize > 500_000
		);
		const [starts] = performance.getEntriesByName('worker starts');
		return (starts?.startTime ?? Infinity) - (library?.responseEnd ?? 0);
	});
	expect(seen.after.files.worker).toHaveLength(1);
	expect(waited).toBeLessThan(3000);
	server.close();
});

test('a street file that is sent on to another site is not used and leads to the notice', async ({
	page
}) => {
	const elsewhere = await listening(4183, async (path) => {
		const { body } = await build(path);
		return new Response(body, { headers: { 'Access-Control-Allow-Origin': '*' } });
	});
	const { server, home } = await listening(4184, (path) =>
		path.includes('/assets/streets.')
			? Promise.resolve(
					new Response(null, { status: 302, headers: { Location: elsewhere.home + path.slice(1) } })
				)
			: build(path)
	);
	await page.goto(home);
	await expect(page.getByRole('alert')).toContainText('המשחק לא נטען', { timeout: 20_000 });
	await expect(page.locator('.map')).toHaveCount(0);
	server.close();
	elsewhere.server.close();
});
