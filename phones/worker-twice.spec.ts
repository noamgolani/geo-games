import { expect, test, vi } from 'vitest';
import type { Phone } from './phone.ts';
import { cells, type Row, tellTheCase, workerTwice } from './worker-twice.ts';

const sent = (asked: number, origin = 'https://rehov.app') => ({
	asked,
	origin,
	bytes: 10,
	ended: asked + 1
});

const row = (worker: ReturnType<typeof sent>[]): Row => ({
	which: 'B',
	round: 2,
	visit: 'after',
	page: {
		case: 'B',
		starts: [1400.4],
		downloads: [{ asked: 1000, received: 1300.6, transferSize: 10, initiatorType: 'link' }]
	},
	seen: {
		gameAsksForStreets: [900],
		files: { worker, trees: [sent(1432)], areas: [sent(1431)] }
	}
});

test('a row counts from the first worker request and shows the second', () => {
	expect(cells(row([sent(1000), sent(1414, 'none')]))).toEqual([
		'B',
		'2 after',
		'301',
		'400',
		'431',
		'2',
		'+414 (Origin: none)',
		''
	]);
	expect(cells(row([sent(1000)])).slice(5)).toEqual(['1', 'none', '']);
	expect(cells(row([])).slice(2, 6)).toEqual(['not seen', 'not seen', 'not seen', '0']);
});

test('the page is told its case, and each worker start is noted', () => {
	const Worker = vi.fn<(url: string) => void>(function start() {});
	const page = { Worker, workerCase: '', workerStarts: [] as number[] };
	new Function('window', 'Worker', tellTheCase('D'))(page, Worker);
	expect(new page.Worker('worker.js')).toBeInstanceOf(Worker);
	expect(page.workerCase).toBe('D');
	expect(page.workerStarts).toEqual([expect.any(Number)]);
	expect(Worker).toHaveBeenCalledWith('worker.js');
});

test('each visit is served from its own folder with its own case', async () => {
	const html = '<head></head><script src="/_app/immutable/entry/app.js"></script>';
	const site = workerTwice(() => Promise.resolve(new Response(html)));
	const opened: string[] = [];
	vi.spyOn(console, 'log').mockReturnValue();
	const phone: Pick<Phone, 'open' | 'run'> = {
		run: () => Promise.reject(new Error('never asked')),
		open: async (link = '') => {
			opened.push(link);
			const page = await (await site.answer(`/${link}`)).text();
			expect(page).toContain(`"/${link}_app/immutable/entry/app.js"`);
			expect(page).toContain(`src="/${link}game-asks.js"`);
			const script = await (await site.answer(`/${link}game-asks.js`)).text();
			expect(script).toContain(`workerCase = '${link[0]}'`);
			throw new Error('stop here');
		}
	};
	await expect(site.prove(phone, 2)).rejects.toThrow('8 visits failed and 0 were not made');
	expect(opened).toEqual([
		'A1/during/',
		'B1/during/',
		'C1/during/',
		'D1/during/',
		'B2/after/',
		'C2/after/',
		'D2/after/',
		'A2/after/'
	]);
});
