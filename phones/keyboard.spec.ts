import { afterEach, expect, test, vi } from 'vitest';
import { lines } from '../src/lib/ink';
import { namedStreet } from './keyboard';

afterEach(() => vi.unstubAllGlobals());

test('the box of the named street is measured from its lines, not from its name', () => {
	const street = {
		code: 1,
		he: 'שם',
		en: ['Name'],
		type: '',
		km: 1,
		lines: [
			[
				[10, 20],
				[30, 60]
			]
		] as [number, number][][]
	};
	const data = lines([street], true, [1], 16);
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
