import { clean } from './names.ts';

const longestTyped = 80;

const mostDigits = 4;

const personal = (text: string): boolean =>
	/@|:\/\/|www\./iu.test(text) || (text.match(/\p{Nd}/gu) ?? []).length > mostDigits;

export const missText = (typed: string): string | undefined => {
	if (typed.length > longestTyped || personal(typed) || personal(typed.normalize('NFKC'))) return;
	const text = clean(typed).join(' ').toLowerCase();
	return /^[א-תa-z0-9 ]{2,40}$/u.test(text) ? text : undefined;
};
