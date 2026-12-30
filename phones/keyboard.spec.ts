import { afterEach, expect, test, vi } from 'vitest';
import { namedStreet, wrongGuess } from './keyboard';

afterEach(() => vi.unstubAllGlobals());

test('the box of the named street is measured from its lines, not from its name', () => {
	const data = {
		features: [
			{
				geometry: {
					type: 'MultiLineString',
					coordinates: [
						[
							[10, 20],
							[30, 60]
						]
					]
				}
			},
			{ geometry: { type: 'Point', coordinates: [90, 90] } }
		]
	};
	const map = {
		getSource: () => ({ serialize: () => ({ data }) }),
		project: ([x, y]: [number, number]) => ({ x, y })
	};
	const element = { map, getBoundingClientRect: () => ({ left: 0, top: 0 }) };
	vi.stubGlobal('document', { querySelector: () => element });
	vi.stubGlobal('visualViewport', { offsetTop: 0 });
	vi.stubGlobal('innerWidth', 360);
	expect(namedStreet()).toEqual({ left: 10, right: 30, top: 20, bottom: 60, width: 360 });
});

const line = (left: number, right: number, top: number) => ({
	left,
	right,
	top,
	bottom: top + 20
});

const element = (left: number, right: number) => ({
	getBoundingClientRect: () => line(left, right, 340)
});

test('the wrong guess is measured from the top of what the keyboard leaves visible', () => {
	const shown = new Map([
		['form.missed .strip p', { ...element(16, 200), innerText: ' No such street ' }],
		['.strip .share', { ...element(208, 374), children: [element(290, 310), element(310, 374)] }]
	]);
	vi.stubGlobal('document', { querySelector: (selector: string) => shown.get(selector) });
	vi.stubGlobal('visualViewport', { offsetTop: 10 });
	vi.stubGlobal('innerWidth', 390);
	expect(wrongGuess()).toEqual({
		message: 'No such street',
		messageBox: line(16, 200, 330),
		score: line(208, 374, 330),
		figures: [line(290, 310, 330), line(310, 374, 330)],
		width: 390
	});
});
