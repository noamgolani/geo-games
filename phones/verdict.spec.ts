import { expect, test } from 'vitest';
import { faults, mapInView, sorted } from './verdict.ts';

const loaded = { visible: 700, textBox: 60, scrolled: 0, mapTop: 200, mapBottom: 600 };
const typing = { visible: 400, textBox: 60, scrolled: 0, mapTop: 200, mapBottom: 400 };
const street = { left: 40, right: 300, top: 220, bottom: 380, width: 390 };

test('a street above the keyboard on a page that stays put has no faults', () => {
	expect(faults(loaded, typing, typing, street)).toEqual([]);
	expect(mapInView(typing)).toBe(200);
});

test('a street behind the keyboard is a fault, also when the map continues under it', () => {
	const covered = { ...typing, mapBottom: 700 };
	expect(faults(loaded, covered, covered, { ...street, bottom: 520 })).toEqual([
		'the named street ends 120 px below the visible map'
	]);
	expect(mapInView(covered)).toBe(200);
});

test('a page that scrolls and a text box that jumps are faults', () => {
	const jumped = { ...typing, scrolled: 50, textBox: 10 };
	expect(faults(loaded, typing, jumped, street)).toEqual([
		'the page scrolled 50 px',
		'the text box moved from 60 px to 60 px, then 10 px'
	]);
});

test('a known fault is set apart from a new one, and nothing is known by default', () => {
	const found = ['the street is hidden', 'the page scrolled 50 px'];
	expect(sorted(found, /hidden$/u)).toEqual({ expected: [found[0]], fresh: [found[1]] });
	expect(sorted(found)).toEqual({ expected: [], fresh: found });
});
