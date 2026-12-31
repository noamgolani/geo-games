import { afterEach, expect, test, vi } from 'vitest';
import { watchTaps } from './taps.ts';

afterEach(() => {
	vi.unstubAllGlobals();
	globalThis.tapsSeen = undefined;
});

class Shown {
	id = '';
	localName = 'button';
	textContent = 'a nickname';
	closest = () => this;
}

type Heard = { target: Shown | null; timeStamp: number };
type Hear = (event: Heard) => void;

test('each event is kept once, with its element and no text of the page', () => {
	const heard = new Map<string, Hear>();
	const listen = vi.fn<(type: string, hear: Hear) => void>((type, hear) => {
		heard.set(type, hear);
	});
	const [other, leave, outside] = [new Shown(), new Shown(), new Shown()];
	vi.stubGlobal('addEventListener', listen);
	vi.stubGlobal('Element', Shown);
	vi.stubGlobal('document', { querySelectorAll: () => [other, leave] });
	vi.stubGlobal('performance', { now: () => 100.2 });
	watchTaps();
	const watched = listen.mock.calls.length;
	watchTaps();
	expect(listen).toHaveBeenCalledTimes(watched);
	heard.get('touchstart')?.({ target: leave, timeStamp: 120.4 });
	heard.get('click')?.({ target: null, timeStamp: 130 });
	heard.get('mousedown')?.({ target: outside, timeStamp: 140 });
	expect(globalThis.tapsSeen).toEqual([
		'100 the test taps',
		'100 the test taps',
		'120 touchstart button (button 2 of the dialog)',
		'130 click page',
		'140 mousedown button'
	]);
});
