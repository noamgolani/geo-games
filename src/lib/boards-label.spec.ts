import { expect, test } from 'vitest';
import { labelParts, plainLabel } from './boards-label.ts';
import { en, he } from './strings.ts';

const label = (words: typeof he, names: string[], members: number) =>
	labelParts(words, names, members)
		.map(({ text }) => text)
		.join('');

test('a board is named by its other people, two names and the number of the rest', () => {
	expect(label(he, ['דנה', 'יוסי'], 5)).toBe('דנה, יוסי ועוד 2');
	expect(label(he, ['סבתא של איתי', 'Maya'], 3)).toBe('סבתא של איתי ו-Maya');
	expect(label(he, ['Maya', 'דנה'], 3)).toBe('Maya ודנה');
	expect(label(he, ['Maya', '7 נועה'], 3)).toBe('Maya ו-7 נועה');
	expect(label(he, ['דנה'], 2)).toBe('דנה');
	expect(label(he, [], 1)).toBe('רק אתם בינתיים');
	expect(label(en, ['Dana', 'יוסי'], 5)).toBe('Dana, יוסי and 2 more');
	expect(label(en, ['Dana', 'יוסי'], 3)).toBe('Dana and יוסי');
	expect(label(en, [], 1)).toBe('Only you so far');
});

test('each name is its own part, and isolated in the text a screen reader gets', () => {
	const inHebrew = labelParts(he, ['דנה', 'Maya'], 6);
	expect(inHebrew.filter(({ name }) => name).map(({ text }) => text)).toEqual(['דנה', 'Maya']);
	expect(plainLabel(inHebrew)).toBe('\u2068דנה\u2069, \u2068Maya\u2069 ועוד 3');
	expect(plainLabel(labelParts(en, ['דנה', 'Maya'], 3))).toBe(
		'\u2068דנה\u2069 and \u2068Maya\u2069'
	);
});
