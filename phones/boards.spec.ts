import { afterEach, expect, test, vi } from 'vitest';
import { he } from '../src/lib/boards-strings.ts';
import { loadingStrip, panelNow } from './boards';

afterEach(() => vi.unstubAllGlobals());

const box = (top: number, bottom: number) => ({
	getBoundingClientRect: () => ({ left: 16, right: 386, top, bottom })
});

test.each([
	['Safari, whose boxes start at the visible area', 203, 179, 231],
	['Chrome, whose boxes start at the page behind it', 0, 382, 434]
])('the nickname box is measured from the top of what is visible in %s', (_, down, top, bottom) => {
	const dialog = {
		...box(88, 511),
		querySelector: (part: string) => new Map([['#nickname', box(top, bottom)]]).get(part),
		querySelectorAll: () => []
	};
	vi.stubGlobal('document', { querySelector: () => dialog });
	vi.stubGlobal('visualViewport', { height: 411, offsetTop: 203, pageTop: 203 });
	vi.stubGlobal('scrollY', down);
	vi.stubGlobal('innerWidth', 402);
	expect(panelNow()?.field).toEqual({ left: 16, right: 386, top: 179, bottom: 231 });
});

const strip = { title: he.opening, rows: 0 };
const board = { title: 'dana', rows: 51 };

test.each([
	['is returned when it shows', [null, strip, board], strip],
	['is missed when the board of 50 is already open', [null, board], null]
])('the loading strip %s', async (_, panels, found) => {
	const shown = panels.values();
	expect(await loadingStrip({ run: () => Promise.resolve(shown.next().value) as never })).toEqual(
		found
	);
});
