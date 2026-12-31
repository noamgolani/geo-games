import { setTimeout as wait } from 'node:timers/promises';
import { pictures, publish, until, type Phone } from './phone.ts';

const sides = () => {
	const dialog = document.querySelector<HTMLElement>('dialog[open]:has(img)');
	if (!dialog || innerWidth < innerHeight) return null;
	const [left = 0, right = 0] = ['left', 'right'].map((side) => {
		const probe = document.createElement('div');
		probe.style.width = `env(safe-area-inset-${side})`;
		document.body.append(probe);
		const { width } = probe.getBoundingClientRect();
		probe.remove();
		return width;
	});
	const frame = dialog.getBoundingClientRect();
	const content = [...dialog.querySelectorAll('img, p, a, button')].map((element) =>
		element.getBoundingClientRect()
	);
	return {
		width: innerWidth,
		height: innerHeight,
		safe: { left, right },
		window: { left: Math.round(frame.left), right: Math.round(innerWidth - frame.right) },
		content: {
			left: Math.round(Math.min(...content.map((box) => box.left))),
			right: Math.round(innerWidth - Math.max(...content.map((box) => box.right)))
		},
		scrolls: dialog.scrollHeight - dialog.clientHeight
	};
};

type Sides = { left: number; right: number };

export const sideFaults = ({ safe, content }: { safe: Sides; content: Sides }) => {
	if (safe.left + safe.right === 0) return ['the phone reports no safe area at its sides'];
	return (['left', 'right'] as const)
		.filter((side) => content[side] < Math.floor(safe[side]))
		.map(
			(side) =>
				`the share window has content ${content[side]} px from the ${side} edge, inside the ${safe[side]} px kept for the camera`
		);
};

export const shareOnItsSide = async (
	phone: Phone,
	turn: (orientation: string) => Promise<void>
) => {
	const picture = pictures(phone, 'landscape');
	try {
		await turn('UIA_DEVICE_ORIENTATION_LANDSCAPERIGHT');
		await until('the share window is open on the turned phone', () => phone.run(sides), 30);
		await wait(1000);
		await picture('share');
		const found = await until('the share window is measured', () => phone.run(sides));
		const faults = publish(phone, 'landscape', {
			about: phone.about,
			faults: sideFaults(found),
			...found
		});
		if (faults.length > 0) throw new Error(faults.join('; '));
	} catch (error) {
		await picture('failed').catch(console.error);
		throw error;
	} finally {
		await turn('PORTRAIT').catch(console.error);
	}
};
