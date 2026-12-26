import { expect, test } from 'vitest';
import { keyboardWatch } from './keyboard';

test('the keyboard counts as open while it covers over a quarter of the screen, and closed after it', () => {
	const open = keyboardWatch();
	expect(open({ width: 412, height: 800 })).toBe(false);
	expect(open({ width: 412, height: 480 })).toBe(true);
	expect(open({ width: 412, height: 800 })).toBe(false);
});

test('a browser bar sliding in is not a keyboard', () => {
	const open = keyboardWatch();
	open({ width: 412, height: 800 });
	expect(open({ width: 412, height: 740 })).toBe(false);
});

test('turning the phone to landscape is not a keyboard, and one opened there still counts', () => {
	const open = keyboardWatch();
	open({ width: 412, height: 800 });
	expect(open({ width: 915, height: 360 })).toBe(false);
	expect(open({ width: 915, height: 160 })).toBe(true);
});
