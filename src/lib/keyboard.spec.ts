import { expect, test } from 'vitest';
import { heightWhileTyping } from './keyboard';

test('the height left above the keyboard, while it covers over a quarter of the screen, and none after it', () => {
	const height = heightWhileTyping();
	expect(height({ width: 412, height: 800 })).toBe(0);
	expect(height({ width: 412, height: 480 })).toBe(480);
	expect(height({ width: 412, height: 800 })).toBe(0);
});

test('a browser bar sliding in is not a keyboard', () => {
	const height = heightWhileTyping();
	height({ width: 412, height: 800 });
	expect(height({ width: 412, height: 740 })).toBe(0);
});

test('turning the phone to landscape is not a keyboard, and one opened there still counts', () => {
	const height = heightWhileTyping();
	height({ width: 412, height: 800 });
	expect(height({ width: 915, height: 360 })).toBe(0);
	expect(height({ width: 915, height: 160 })).toBe(160);
});
