import type { Page } from '@playwright/test';
import type { TraceEvent } from '../tools/speed/script-time.ts';

export { areasReady, awake } from '../e2e/map.ts';
export { openKeyboard, settled } from '../e2e/play.ts';

const categories = [
	'devtools.timeline',
	'v8.execute',
	'blink.user_timing',
	'gpu',
	'cc',
	'toplevel'
];

export const traced = async (page: Page, path: string | undefined, act: () => Promise<void>) => {
	const browser = page.context().browser();
	await browser?.startTracing(page, { categories, path });
	await act();
	const trace: { traceEvents: TraceEvent[] } = JSON.parse(String(await browser?.stopTracing()));
	return trace.traceEvents;
};

export const pageIdle = (page: Page) =>
	page.evaluate(
		() =>
			new Promise((done) => {
				requestIdleCallback(done);
			})
	);

export const mapIdle = () =>
	new Promise<void>((done) => {
		const check = () => {
			if (!document.querySelector('.map[aria-busy="false"]')) return;
			observer.disconnect();
			done();
		};
		const observer = new MutationObserver(check);
		observer.observe(document, { subtree: true, attributes: true, attributeFilter: ['aria-busy'] });
		check();
	});
