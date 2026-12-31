import { en, type he } from './strings.ts';

type Part = { text: string; name?: boolean };

const lastJoint = (english: boolean, name: string) => {
	if (english) return ' and ';
	return /^[א-ת]/u.test(name) ? ' ו' : ' ו-';
};

export const labelParts = (words: typeof he, names: string[], members: number): Part[] => {
	const english = words === en;
	const [first, second] = names;
	if (first === undefined) return [{ text: english ? 'Only you so far' : 'רק אתם בינתיים' }];
	const more = words.more_beaches(members - 1 - names.length);
	const parts: Part[] = [{ text: first, name: true }];
	if (second !== undefined)
		parts.push(
			{ text: more === '' ? lastJoint(english, second) : ', ' },
			{ text: second, name: true }
		);
	return [...parts, { text: more }];
};

export const plainLabel = (parts: Part[]): string =>
	parts.map(({ text, name }) => (name ? `\u2068${text}\u2069` : text)).join('');
