import { expect, test } from 'vitest';
import {
	aboveFormBar,
	headingFaults,
	keptFaults,
	type Panel,
	refusalFaults,
	typingFaults
} from './boards-verdict.ts';

const across = { left: 16, right: 396 };

const panel: Panel = {
	title: 'dana',
	text: '',
	focus: 'boards-title',
	visible: 500,
	width: 412,
	pageScrolled: 0,
	scrolled: 300,
	below: 0,
	rows: 51,
	panel: { left: 0, right: 412, top: 0, bottom: 500 },
	field: { ...across, top: 100, bottom: 144 },
	line: { ...across, top: 150, bottom: 170 },
	submit: { ...across, top: 440, bottom: 484 },
	top: { ...across, top: 0, bottom: 48 },
	columns: { ...across, top: 47, bottom: 110 }
};

test('a panel with everything in view has no faults', () => {
	expect(typingFaults(panel, 'while typing')).toEqual([]);
	expect(refusalFaults(panel)).toEqual([]);
	expect(keptFaults(panel, panel)).toEqual([]);
	expect(headingFaults(panel)).toEqual([]);
});

test('a nickname box behind the keyboard is a fault, and so is its line', () => {
	const covered = { ...panel, visible: 140 };
	expect(typingFaults(covered, 'while typing')).toEqual([
		'the nickname box is not in full view above the keyboard while typing'
	]);
	expect(refusalFaults(covered)).toEqual([
		'the line that refuses the nickname is not in full view'
	]);
});

test('the words of the line must end above the form bar of Safari, its empty space need not', () => {
	const turned = {
		...panel,
		visible: 90,
		field: { ...across, top: 19, bottom: 71 },
		line: { ...across, top: 71, bottom: 103 }
	};
	const words = { above: 5, under: 9 };
	expect(refusalFaults(turned)).toHaveLength(1);
	expect(refusalFaults(aboveFormBar(turned, 80, words))).toEqual([]);
	expect(typingFaults(aboveFormBar(turned, 80, words), 'on its side')).toEqual([]);
	expect(refusalFaults(aboveFormBar(turned, 72, words))).toHaveLength(1);
	const twoLines = { ...turned, line: { ...across, top: 71, bottom: 123 } };
	expect(refusalFaults(aboveFormBar(twoLines, 80, words))).toHaveLength(1);
	expect(typingFaults(aboveFormBar(turned, 40, words), 'on its side')).toHaveLength(1);
});

test('a Join button out of reach, and a page that scrolls behind the panel, are faults', () => {
	expect(keptFaults(panel, { ...panel, submit: null, below: 90, pageScrolled: 40 })).toEqual([
		'90 px are left below the end of the panel',
		'the Join button is not in full view at the end of the panel',
		'the page behind the panel scrolled'
	]);
	expect(keptFaults(panel, { ...panel, scrolled: 0 })).toEqual(['the privacy text did not scroll']);
});

test('column headings that scroll away or leave the title are faults', () => {
	const away = { ...across, top: -200, bottom: -137 };
	expect(headingFaults({ ...panel, columns: away })).toEqual([
		'the column headings are not in full view after scrolling',
		'the column headings start at -200 px, and the title ends at 48 px'
	]);
});
