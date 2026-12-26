import { expect, test, vi } from 'vitest';

const opened = async (lang: string, storage?: Map<string, string>) => {
	const page = { documentElement: { lang }, body: { dir: lang === 'he' ? 'rtl' : 'ltr' } };
	vi.stubGlobal('document', page);
	vi.stubGlobal('localStorage', {
		setItem: (key: string, value: string) => {
			if (!storage) throw new Error('storage blocked');
			storage.set(key, value);
		}
	});
	vi.resetModules();
	const language = await import('./language.svelte.ts');
	const shown = () => ({
		languages: (['he', 'en'] as const).filter((name) => language.showing(name)),
		title: language.t().title,
		lang: page.documentElement.lang,
		dir: page.body.dir
	});
	return { ...language, shown };
};

test('the built page holds both languages until the first paint has chosen one', async () => {
	const { shown, start } = await opened('en');
	expect(shown().languages).toEqual(['he', 'en']);
	start();
	expect(shown().languages).toEqual(['en']);
});

test.each(['he', 'en'] as const)('a page first painted in %s starts in it', async (lang) => {
	const game = await opened(lang);
	game.start();
	expect(game.shown().title).toBe(game[lang].title);
	expect(game.shown().languages).toEqual([lang]);
});

test('switching changes the words and the direction, and is remembered both ways', async () => {
	const storage = new Map<string, string>();
	const { en, he, shown, start, switchLanguage } = await opened('he', storage);
	start();
	switchLanguage();
	expect(shown()).toEqual({ languages: ['en'], title: en.title, lang: 'en', dir: 'ltr' });
	expect(storage.get('language')).toBe('en');
	switchLanguage();
	expect(shown()).toEqual({ languages: ['he'], title: he.title, lang: 'he', dir: 'rtl' });
	expect(storage.get('language')).toBe('he');
});

test('with storage blocked the language still switches', async () => {
	const { en, shown, start, switchLanguage } = await opened('he');
	start();
	switchLanguage();
	expect(shown()).toEqual({ languages: ['en'], title: en.title, lang: 'en', dir: 'ltr' });
});
