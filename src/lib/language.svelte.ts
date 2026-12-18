import { browser } from '$app/env';
import { en, he } from './strings.ts';

const tables = { he, en };

let language: keyof typeof tables = $state(
	browser && document.documentElement.lang === 'en' ? 'en' : 'he'
);

export const t = () => tables[language];

export const remember = (key: string, value: string) => {
	try {
		localStorage.setItem(key, value);
	} catch {}
};

export const switchLanguage = () => {
	language = language === 'he' ? 'en' : 'he';
	document.documentElement.lang = language;
	document.body.dir = language === 'he' ? 'rtl' : 'ltr';
	remember('language', language);
};
