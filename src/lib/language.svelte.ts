import { en, he } from './strings.ts';

export { en, he, inOneLine } from './strings.ts';

const tables = { he, en };

let shown: 'both' | keyof typeof tables = $state('both');

export const showing = (language: keyof typeof tables) =>
	shown !== (language === 'he' ? 'en' : 'he');

export const t = () => tables[shown === 'en' ? 'en' : 'he'];

export const start = () => {
	shown = document.documentElement.lang === 'en' ? 'en' : 'he';
};

export const remember = (key: string, value: string) => {
	try {
		localStorage.setItem(key, value);
	} catch {}
};

export const switchLanguage = () => {
	shown = shown === 'en' ? 'he' : 'en';
	document.documentElement.lang = shown;
	document.body.dir = shown === 'he' ? 'rtl' : 'ltr';
	remember('language', shown);
};
