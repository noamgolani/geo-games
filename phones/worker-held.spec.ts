import { expect, test, vi } from 'vitest';
import type { Phone } from './phone.ts';
import { cells, type Row, tellTheCase, workerHeld } from './worker-held.ts';

const sent = (asked: number, origin = 'https://rehov.app') => ({
	asked,
	origin,
	bytes: 10,
	ended: asked + 1
});

const row = (worker: ReturnType<typeof sent>[]): Row => ({
	which: 'E',
	round: 2,
	visit: 'held',
	page: {
		case: 'E',
		starts: [1400.4],
		loads: [1390.4],
		downloads: [{ asked: 1000, received: 1300.6, transferSize: 10, initiatorType: 'link' }]
	},
	seen: {
		gameAsksForStreets: [900],
		workerStarts: [1405],
		files: { worker, trees: [sent(1432)], areas: [sent(1431)] }
	}
});

test('a row counts from the first worker request and shows the second', () => {
	expect(cells(row([sent(1000), sent(1414, 'none')]))).toEqual([
		'E',
		'2 held',
		'301',
		'400',
		'yes',
		'10',
		'431',
		'2',
		'+414 (Origin: none)',
		''
	]);
	expect(cells(row([sent(1000)])).slice(7)).toEqual(['1', 'none', '']);
	expect(cells(row([])).slice(7)).toEqual(['0', 'none', '']);
});

test('the page is told its case, and each worker start is noted', () => {
	const Worker = vi.fn<(url: string) => void>(function start() {});
	const document = new EventTarget();
	const page = {
		Worker,
		workerLoads: [] as number[],
		workerCase: '',
		workerStarts: [] as number[]
	};
	new Function('window', 'Worker', 'document', tellTheCase('G'))(page, Worker, document);
	const ended = new Event('load');
	Object.defineProperty(ended, 'target', { value: { href: '/workers/worker.js' } });
	document.dispatchEvent(ended);
	expect(page.workerLoads).toEqual([expect.any(Number)]);
	expect(new page.Worker('worker.js')).toBeInstanceOf(Worker);
	expect(page.workerCase).toBe('G');
	expect(page.workerStarts).toEqual([expect.any(Number)]);
	expect(Worker).toHaveBeenCalledWith('worker.js');
});

test('each visit is served from its own folder with its own case', async () => {
	const html = '<head></head><script src="/_app/immutable/entry/app.js"></script>';
	const site = workerHeld(() => Promise.resolve(new Response(html)));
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
		'E1/held/',
		'F1/held/',
		'G1/held/',
		'H1/during/',
		'F2/held/',
		'G2/held/',
		'H2/after/',
		'E2/held/'
	]);
});
