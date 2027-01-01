import { once } from 'node:events';
import { createServer } from 'node:http';
import { expect, test } from '@playwright/test';
import { fileAt } from '../phones/boards-site';
import { countRequests, send, visits } from '../phones/requests';

const listening = async (
	port: number,
	answer: (path: string, body?: string, headers?: Record<string, string>) => Promise<Response>
) => {
	const server = createServer(async ({ url = '/', headers }, response) =>
		send(await answer(url, '', { Origin: headers.origin ?? '' }), response)
	);
	server.listen(port);
	await once(server, 'listening');
	return { server, home: `http://localhost:${port}/` };
};

const build = (path: string) => fileAt(path, 'build');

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
