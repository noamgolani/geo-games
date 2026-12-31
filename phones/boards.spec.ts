import { afterEach, expect, test, vi } from 'vitest';
import { panelNow } from './boards';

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
