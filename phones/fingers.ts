import type { Point } from './verdict.ts';

export type Path = { from: Point; to: Point };

const code = {
	slot: 0x2f,
	x: 0x35,
	y: 0x36,
	tracking: 0x39,
	pressure: 0x3a,
	touch: 0x14a
};
const steps = 12;

export const glassIn = (list: string) => {
	const screens = list
		.split(/^add device/mu)
		.filter((device) => device.includes('ABS_MT_SLOT') && device.includes('ABS_MT_POSITION_X'));
	const device = screens.find((one) => one.includes('multi_touch_1"')) ?? screens[0];
	const file = /\/dev\/input\/event\d+/u.exec(device ?? '')?.[0];
	if (!device || !file) throw new Error(`Android lists no touch screen:\n${list}`);
	const largest = (axis: string) =>
		Number(new RegExp(`${axis}\\s*:.*?max (\\d+)`, 'u').exec(device)?.[1] ?? 0);
	return {
		file,
		x: largest('ABS_MT_POSITION_X'),
		y: largest('ABS_MT_POSITION_Y'),
		pressure: largest('ABS_MT_PRESSURE'),
		touch: device.includes('BTN_TOUCH')
	};
};

const packed = (events: [type: number, code: number, value: number][]) =>
	Buffer.concat(
		[...events, [0, 0, 0] as const].map(([type, what, value]) => {
			const event = Buffer.alloc(24);
			event.writeUInt16LE(type, 16);
			event.writeUInt16LE(what, 18);
			event.writeInt32LE(value, 20);
			return event;
		})
	).toString('base64');

export const touchCommand = (
	glass: ReturnType<typeof glassIn>,
	[width, height]: Point,
	paths: Path[]
) => {
	const frames = Array.from({ length: steps + 1 }, (_, step) => {
		const at = (from: number, to: number, size: number, largest: number) =>
			Math.round(((from + ((to - from) * step) / steps) / size) * largest);
		return packed([
			...paths.flatMap(({ from, to }, finger): [number, number, number][] => [
				[3, code.slot, finger],
				...(step === 0 ? [[3, code.tracking, finger + 1] as [number, number, number]] : []),
				[3, code.x, at(from[0], to[0], width, glass.x)],
				[3, code.y, at(from[1], to[1], height, glass.y)],
				[3, code.pressure, Math.ceil(glass.pressure / 2)]
			]),
			...(step === 0 && glass.touch ? [[1, code.touch, 1] as [number, number, number]] : [])
		]);
	});
	const lifted = packed([
		...paths.flatMap((_, finger): [number, number, number][] => [
			[3, code.slot, finger],
			[3, code.tracking, -1]
		]),
		...(glass.touch ? [[1, code.touch, 0] as [number, number, number]] : [])
	]);
	return `su 0 sh -c 'exec 3>${glass.file}; for f in ${frames.join(' ')}; do echo $f | base64 -d >&3; sleep 0.02; done; sleep 0.3; echo ${lifted} | base64 -d >&3'`;
};
