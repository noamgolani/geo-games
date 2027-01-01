import { expect, test } from 'vitest';
import { glassIn, touchCommand } from './fingers.ts';

const screen = (at: number, name: string) => `add device ${at}: /dev/input/event${at}
  name:     "${name}"
  events:
    ABS (0003): ABS_MT_SLOT           : value 0, min 0, max 9, fuzz 0, flat 0, resolution 0
                ABS_MT_POSITION_X     : value 0, min 0, max 32767, fuzz 0, flat 0, resolution 0
                ABS_MT_POSITION_Y     : value 0, min 0, max 32767, fuzz 0, flat 0, resolution 0
                ABS_MT_PRESSURE       : value 0, min 0, max 1024, fuzz 0, flat 0, resolution 0
`;

const list = `add device 1: /dev/input/event0\n  name:     "Power Button"\n${screen(3, 'virtio_input_multi_touch_10')}${screen(4, 'virtio_input_multi_touch_1')}`;

test('the first touch screen of the emulator is used, and no touch screen stops the run', () => {
	expect(glassIn(list)).toEqual({
		file: '/dev/input/event4',
		x: 32767,
		y: 32767,
		pressure: 1024,
		touch: false
	});
	expect(() => glassIn('add device 1: /dev/input/event0')).toThrow('no touch screen');
});

test('two fingers go down together, move, and are lifted together', () => {
	const command = touchCommand(
		glassIn(list),
		[1000, 2000],
		[
			{ from: [400, 1000], to: [100, 1000] },
			{ from: [600, 1000], to: [900, 1000] }
		]
	);
	const frames = [...command.matchAll(/[\w+/]{32,}=*/gu)].map(([frame]) => {
		const bytes = Buffer.from(frame, 'base64');
		return Array.from({ length: bytes.length / 24 }, (_, at) => [
			bytes.readUInt16LE(at * 24 + 16),
			bytes.readUInt16LE(at * 24 + 18),
			bytes.readInt32LE(at * 24 + 20)
		]);
	});
	const values = (frame: number, code: number) =>
		frames
			.at(frame)
			?.filter(([, what]) => what === code)
			.map(([, , value]) => value);
	expect(frames).toHaveLength(14);
	expect(values(0, 0x39)).toEqual([1, 2]);
	expect(values(0, 0x35)).toEqual([13_107, 19_660]);
	expect(values(-2, 0x35)).toEqual([3277, 29_490]);
	expect(values(-1, 0x39)).toEqual([-1, -1]);
	expect(frames.every((frame) => frame.at(-1)?.every((value) => value === 0))).toBe(true);
});
