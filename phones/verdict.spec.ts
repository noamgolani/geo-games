import { expect, test } from 'vitest';
import {
	faults,
	insideFaults,
	mapInView,
	outsideFaults,
	touchFaults,
	wrongGuessFaults,
	type Location,
	type Point,
	type Touched
} from './verdict.ts';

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

const miss = {
	message: 'No such street, beach or port',
	messageBox: { left: 16, right: 230, top: 326, bottom: 346 },
	score: { left: 238, right: 374, top: 326, bottom: 346 },
	figures: [
		{ left: 290, right: 310, top: 326, bottom: 346 },
		{ left: 310, right: 374, top: 326, bottom: 346 }
	],
	width: 390
};

test('a wrong guess with its message and the score in view has no faults', () => {
	expect(wrongGuessFaults(typing, typing, miss, miss.message)).toEqual([]);
});

test('a wrong message, a message or a score out of view, and a jump are faults', () => {
	const wrong = {
		...miss,
		message: '',
		messageBox: { ...miss.messageBox, top: 390, bottom: 410 },
		figures: [{ left: 310, right: 374, top: 346, bottom: 366 }]
	};
	expect(wrongGuessFaults(typing, { ...typing, scrolled: 20 }, wrong, miss.message)).toEqual([
		'the wrong guess says "", not "No such street, beach or port"',
		'the message of the wrong guess is not in full view',
		'the score is not in full view after the wrong guess',
		'the page scrolled from 0 px to 20 px at the guess'
	]);
});

test('a score that is not shown is a fault', () => {
	const none = { left: 0, right: 0, top: 0, bottom: 0 };
	const hidden = { ...miss, score: none, figures: [none, none] };
	expect(wrongGuessFaults(typing, typing, hidden, miss.message)).toEqual([
		'the score is not in full view after the wrong guess'
	]);
});

const onDizengoff: Point = [34.7738, 32.08178];
const here: Location = {
	secure: true,
	on: true,
	message: 'The blue dot is you',
	dots: [{ at: [34.77381, 32.08177], x: 195, y: 160 }],
	drawn: 1,
	view: [34.7738, 32.08178, 15],
	width: 390
};
const expected = { at: onDizengoff, message: here.message };

test('one dot at the set position, with the button on and nothing moved, has no faults', () => {
	expect(insideFaults(typing, typing, here, expected)).toEqual([]);
});

test('a dot elsewhere, out of the map, with the button off and a jump, is told in full', () => {
	const wrong: Location = {
		...here,
		secure: false,
		on: false,
		message: '',
		dots: [{ at: [34.78, 32.08178], x: 195, y: 330 }]
	};
	expect(insideFaults(typing, { ...typing, textBox: 360 }, wrong, expected)).toEqual([
		'the page is not a secure context',
		'the location says "", not "The blue dot is you"',
		'the location button is not on',
		'the dot is at 34.78, 32.08178, not at 34.7738, 32.08178',
		'the dot is not in the visible map',
		'the text box jumped from 350 px to 360 px at the location'
	]);
});

test('no dot inside the city is a fault', () => {
	expect(insideFaults(typing, typing, { ...here, dots: [], drawn: 0 }, expected)).toEqual([
		'the map holds 0 dots and draws 0'
	]);
});

test('outside the map only the line shows: a dot, a button that is on or a moved map are faults', () => {
	const away: Location = { ...here, on: false, message: 'Outside', dots: [], drawn: 0 };
	expect(outsideFaults(typing, typing, here, away, 'Outside')).toEqual([]);
	const wrong: Location = { ...here, view: [35.2276, 31.7767, 15] };
	expect(outsideFaults(typing, { ...typing, scrolled: 9 }, here, wrong, 'Outside')).toEqual([
		'the location says "The blue dot is you", not "Outside"',
		'the location button is on outside the map',
		'a dot is shown outside the map',
		'the map moved from 34.7738, 32.08178, 15 to 35.2276, 31.7767, 15 outside the map',
		'the page scrolled from 0 px to 9 px outside the map'
	]);
});

const touched = (zoom: number, more: Partial<Touched> = {}): Touched => ({
	zoom,
	limits: [10.6, 16],
	moved: [0, 0],
	reached: [10.6, 16],
	pageZoom: 1,
	scrolled: 0,
	...more
});
const touches = {
	spread: touched(12.9),
	dragged: touched(12.9, { moved: [60, 80] }),
	pinched: touched(10.7),
	smallest: touched(10.6),
	largest: touched(16)
};

test('a map that follows the fingers, stops at its limits and leaves the page alone is right', () => {
	expect(touchFaults('none', touches)).toEqual([]);
});

test('a missing touch-action, a still map and a page that moves are each a fault', () => {
	const still = { ...touches, dragged: touched(12.9) };
	const largest = touched(17, { reached: [10.6, 17], pageZoom: 1.4, scrolled: 12 });
	expect(touchFaults('auto', still)).toEqual([
		'the map has touch-action "auto", not "none"',
		'one finger moved the map by 0 and 0 px, not about 60 and 80'
	]);
	expect(touchFaults('none', { ...touches, largest })).toEqual([
		'the map stops at zoom 17, not at 16',
		'the zoom went from 10.6 to 17',
		'the page itself zoomed to 1.4',
		'the page itself scrolled by 12 px'
	]);
});

test('a page zoom that did not arrive is a fault, not a pass', () => {
	const largest = touched(16, { pageZoom: undefined });
	expect(touchFaults('none', { ...touches, largest })).toEqual([
		"the page's own zoom could not be read"
	]);
});
