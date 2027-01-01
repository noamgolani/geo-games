import { expect, test } from '@playwright/test';
import { countRequests, visits } from '../phones/requests';
import { tellTheCase } from '../phones/worker-twice';
import { build, listening } from './server';

for (const [index, visit] of visits.entries())
	test(`the server is asked once for each data file and the worker when the game asks ${visit} the early download of the streets`, async ({
		page
	}) => {
		const { answer, faults } = countRequests(build);
		const { server, home } = await listening(4181 + index, answer);
		await page.goto(`${home}${visit}/`, { waitUntil: 'commit' });
		expect(await faults(visit, 20)).toEqual([]);
		server.close();
	});

const proofCases = (['B', 'C', 'D'] as const).flatMap((which) =>
	visits.map((visit) => ({ which, visit }))
);

for (const [index, { which, visit }] of proofCases.entries())
	test(`case ${which}: Chrome asks once for each data file and the worker ${visit} the early download`, async ({
		page
	}) => {
		const { answer, faults } = countRequests(build, 1000, {
			folder: `/${which}`,
			script: tellTheCase(which)
		});
		const { server, home } = await listening(4190 + index, answer);
		await page.goto(`${home}${which}/${visit}/`, { waitUntil: 'commit' });
		expect(await faults(visit, 20)).toEqual([]);
		expect(await page.evaluate(() => window.workerCase)).toBe(which);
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
