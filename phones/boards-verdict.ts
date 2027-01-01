import { inside, type Sides } from './verdict.ts';

export type Panel = {
	title: string;
	text: string;
	focus: string;
	visible: number;
	width: number;
	pageScrolled: number;
	scrolled: number;
	below: number;
	rows: number;
	panel: Sides;
	field: Sides | null;
	line: Sides | null;
	submit: Sides | null;
	top: Sides | null;
	columns: Sides | null;
};

const seen = (part: Sides | null, { visible, width }: Panel) =>
	part !== null && inside(part, { left: 0, right: width, top: 0, bottom: visible });

export const typingFaults = (now: Panel, when: string) =>
	seen(now.field, now) ? [] : [`the nickname box is not in full view above the keyboard ${when}`];

export const aboveFormBar = (now: Panel, bar: number, words: { above: number; under: number }) => ({
	...now,
	visible: (now.field?.top ?? Number.NaN) + bar,
	line: now.line && {
		...now.line,
		top: now.line.top + words.above,
		bottom: now.line.bottom - words.under
	}
});

export const refusalFaults = (now: Panel) =>
	seen(now.line, now) ? [] : ['the line that refuses the nickname is not in full view'];

export const keptFaults = (before: Panel, end: Panel) =>
	[
		end.scrolled === 0 && 'the privacy text did not scroll',
		end.below > 1 && `${end.below} px are left below the end of the panel`,
		!seen(end.submit, end) && 'the Join button is not in full view at the end of the panel',
		end.pageScrolled !== before.pageScrolled && 'the page behind the panel scrolled'
	].filter((fault) => fault !== false);

export const headingFaults = (now: Panel) =>
	[
		now.scrolled === 0 && 'the board did not scroll',
		!seen(now.top, now) && 'the title of the board is not in full view after scrolling',
		!seen(now.columns, now) && 'the column headings are not in full view after scrolling',
		Math.abs((now.columns?.top ?? 0) - (now.top?.bottom ?? 0)) > 2 &&
			`the column headings start at ${now.columns?.top} px, and the title ends at ${now.top?.bottom} px`
	].filter((fault) => fault !== false);
