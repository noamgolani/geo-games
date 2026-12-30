import { expect, test, vi } from 'vitest';
import { heightWhileTyping, watchKeyboard } from './keyboard';

test('the height left above the keyboard, while it covers over a quarter of the screen, and none after it', () => {
	const height = heightWhileTyping();
	expect(height({ width: 412, height: 800, scale: 1 })).toBe(0);
	expect(height({ width: 412, height: 480, scale: 1 })).toBe(480);
	expect(height({ width: 412, height: 800, scale: 1 })).toBe(0);
});

test('a browser bar sliding in is not a keyboard', () => {
	const height = heightWhileTyping();
	height({ width: 412, height: 800, scale: 1 });
	expect(height({ width: 412, height: 740, scale: 1 })).toBe(0);
});

test('turning the phone to landscape is not a keyboard, and one opened there still counts', () => {
	const height = heightWhileTyping();
	height({ width: 412, height: 800, scale: 1 });
	expect(height({ width: 915, height: 360, scale: 1 })).toBe(0);
	expect(height({ width: 915, height: 160, scale: 1 })).toBe(160);
});

test('zooming in with two fingers is not a keyboard, and an open one still counts while zoomed and after', () => {
	const height = heightWhileTyping();
	expect(height({ width: 412, height: 800, scale: 1 })).toBe(0);
	expect(height({ width: 206, height: 400, scale: 2 })).toBe(0);
	expect(height({ width: 412, height: 480, scale: 1 })).toBe(480);
	expect(height({ width: 237.69, height: 276.92, scale: 1.7333 })).toBe(480);
	expect(height({ width: 412, height: 480, scale: 1 })).toBe(480);
	expect(height({ width: 206, height: 400, scale: 2 })).toBe(0);
});

test('moving around a zoomed page does not drag the game along', () => {
	const phone = Object.assign(new EventTarget(), { width: 412, height: 800, scale: 1, pageTop: 0 });
	vi.stubGlobal('visualViewport', phone);
	const told: number[][] = [];
	const stop = watchKeyboard((height, top) => told.push([height, top]));
	const change = (now: Partial<VisualViewport>) => {
		Object.assign(phone, now).dispatchEvent(new Event('scroll'));
		return told.at(-1);
	};
	expect(change({ height: 480, pageTop: 60 })).toEqual([480, 60]);
	expect(change({ width: 206, height: 240, scale: 2, pageTop: 200 })).toEqual([480, 60]);
	expect(change({ width: 412, height: 480, scale: 1, pageTop: 30 })).toEqual([480, 30]);
	stop?.();
	vi.unstubAllGlobals();
});
