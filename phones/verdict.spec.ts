import { expect, test } from 'vitest';
import { faults, mapInView } from './verdict.ts';

const typing = {
	visible: 400,
	textBox: 350,
	textBoxEnd: 394,
	scrolled: 0,
	mapTop: 0,
	mapBottom: 320
};
const street = { left: 40, right: 300, top: 40, bottom: 280, width: 390 };

test('a street and a text box above the keyboard, on a page that stays put, have no faults', () => {
	expect(faults(typing, typing, street)).toEqual([]);
	expect(mapInView(typing)).toBe(320);
});

test('a street behind the keyboard is a fault, also when the map continues under it', () => {
	const covered = { ...typing, textBox: 10, textBoxEnd: 54, mapTop: 60, mapBottom: 700 };
	expect(faults(covered, covered, { ...street, top: 70, bottom: 520 })).toEqual([
		'the named street ends 120 px below the visible map'
	]);
	expect(mapInView(covered)).toBe(340);
});

test('a street above the top of the screen is a fault', () => {
	const pushed = { ...typing, mapTop: -100 };
	expect(faults(pushed, pushed, { ...street, top: -30 })).toEqual([
		'the named street starts 30 px above the visible map'
	]);
});

test('a text box behind the keyboard and a page that jumps at the guess are faults', () => {
	const jumped = { ...typing, scrolled: 50, textBox: 390, textBoxEnd: 434 };
	expect(faults(typing, jumped, street)).toEqual([
		'the text box is not in full view above the keyboard',
		'the text box jumped from 350 px to 390 px at the guess',
		'the page scrolled from 0 px to 50 px at the guess'
	]);
});
