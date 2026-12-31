import { writeFileSync } from 'node:fs';
import type { Phone } from './phone.ts';

declare global {
	var tapsSeen: string[] | undefined;
}

export const watchTaps = () => {
	const now = Math.round(performance.now());
	if (globalThis.tapsSeen) {
		globalThis.tapsSeen.push(`${now} the test taps`);
		return;
	}
	const seen = [`${now} the test taps`];
	globalThis.tapsSeen = seen;
	const types =
		'pointerdown pointerup pointercancel touchstart touchend touchcancel mousedown mouseup click focusout';
	for (const type of types.split(' '))
		addEventListener(
			type,
			({ target, timeStamp }) => {
				const element = target instanceof Element ? target : undefined;
				const button = element?.closest('button');
				const buttons = [...document.querySelectorAll('dialog[open] button')];
				const at = button ? buttons.indexOf(button) + 1 : 0;
				const place = at > 0 ? ` (button ${at} of the dialog)` : '';
				const name = element ? element.id || element.localName : 'page';
				seen.push(`${Math.round(timeStamp)} ${type} ${name}${place}`);
			},
			{ capture: true, passive: true }
		);
};

const tapsNow = () => globalThis.tapsSeen?.slice(-40) ?? ['no tap since this page opened'];

export const withTapsWatched = (phone: Phone): Phone => ({
	...phone,
	tapTextBox: async () => {
		await phone.run(watchTaps);
		await phone.tapTextBox();
	},
	tapButton: async (label) => {
		await phone.run(watchTaps);
		await phone.tapButton(label);
	}
});

export const tellTaps = async (phone: Phone, part: string) => {
	const seen = await phone.run(tapsNow).catch(() => ['the page did not answer']);
	const report = ['What the page received, in milliseconds since it opened:', ...seen].join('\n');
	console.log(report);
	writeFileSync(`phones/results/${phone.name}-${part}-taps.txt`, report);
};
