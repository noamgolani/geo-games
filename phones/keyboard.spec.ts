import { afterEach, expect, test, vi } from 'vitest';
import { namedStreet } from './keyboard';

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
