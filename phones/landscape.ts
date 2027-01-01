import { setTimeout as wait } from 'node:timers/promises';
import { pictures, publish, until, type Phone } from './phone.ts';

const windows = () => {
	if (!document.querySelector('dialog[open]:has(img)') || innerWidth < innerHeight) return null;
	const [left = 0, right = 0, bottom = 0] = ['left', 'right', 'bottom'].map((side) => {
		const probe = document.createElement('div');
		probe.style.width = `env(safe-area-inset-${side})`;
		document.body.append(probe);
		const { width } = probe.getBoundingClientRect();
		probe.remove();
		return width;
	});
	return [...document.querySelectorAll('dialog')].map((dialog) => {
		const closed = !dialog.open;
		if (closed) dialog.showModal();
		const content = [
			...dialog.querySelectorAll('h2, img, p, a, li bdi, .move, button:not(.link, li button)')
		].map((element) => element.getBoundingClientRect());
		const found = {
			name: dialog.getAttribute('aria-labelledby') ?? 'share',
			dir: getComputedStyle(dialog).direction,
			width: innerWidth,
			height: innerHeight,
			safe: { left, right, bottom },
			content: {
				left: Math.round(Math.min(...content.map((box) => box.left))),
				right: Math.round(innerWidth - Math.max(...content.map((box) => box.right))),
				bottom: Math.round(innerHeight - Math.max(...content.map((box) => box.bottom)))
			},
			scrolls: dialog.scrollHeight - dialog.clientHeight
		};
		if (closed) dialog.close();
		return found;
	});
};

const turnAround = () => {
	document.body.dir = document.body.dir === 'rtl' ? 'ltr' : 'rtl';
};

type Sides = { left: number; right: number; bottom: number };

export const sideFaults = ({
	name,
	dir,
	safe,
	content,
	scrolls
}: {
	name: string;
	dir: string;
	safe: Sides;
	content: Sides;
	scrolls: number;
}) => {
	if (safe.left + safe.right === 0) return ['the phone reports no safe area at its sides'];
	return (['left', 'right', 'bottom'] as const)
		.filter((side) => content[side] < Math.floor(safe[side]) && !(side === 'bottom' && scrolls > 0))
		.map(
			(side) =>
				`the window ${name} (${dir}) has content ${content[side]} px from the ${side} edge, inside the ${safe[side]} px the phone keeps for itself`
		);
};

export const shareOnItsSide = async (
	phone: Phone,
	turn: (orientation: string) => Promise<void>
) => {
	const picture = pictures(phone, 'landscape');
	try {
		await turn('UIA_DEVICE_ORIENTATION_LANDSCAPERIGHT');
		await until('the share window is open on the turned phone', () => phone.run(windows), 30);
		await wait(1000);
		await picture('share');
		const measure = () => until('the windows are measured', () => phone.run(windows));
		const found = await measure();
		await phone.run(turnAround);
		found.push(...(await measure()));
		const faults = publish(phone, 'landscape', {
			about: phone.about,
			faults: found.flatMap((shown) => sideFaults(shown)),
			windows: found
		});
		if (faults.length > 0) throw new Error(faults.join('; '));
	} catch (error) {
		await picture('failed').catch(console.error);
		throw error;
	} finally {
		await turn('PORTRAIT').catch(console.error);
	}
};
