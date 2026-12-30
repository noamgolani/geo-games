import { clean, hebrew, key, type Names, withoutTypes } from './names';

export type Articles = Map<string, Set<string>>;

export const notArticles = new Set(
	'ה הא האוזנר האז האי הארון הדסה הדר הוברמן הוגו הוד הודיה הוז הולצברג הונא הופיין הופמן הופנקו הופסי הורודצקי הורקנוס הושע הזז היימן היינה היינריך הייקל היכל היל הילדסהיימר הילטון הינריך הירש הירשביין הירשנברג הכהן הלה הלוי הלל הלסינקי הלפרין הלר הניה הנרייטה הס הפטמן הר הראל הרבסט הרברט הרדוף הרהג הרודיון הרוגי הרטגלס הרטוב הרי הרים הרכבי הרמלין הרמן הרן הרנה הרץ הרצוג הרצל הרצפלד הררי השכל'.split(
		' '
	)
);

const bothWays = (word: string): string[] =>
	word.startsWith('ה') && !notArticles.has(word) ? [word, word.slice(1)] : [word];

export const articlesIn = (names: string[], known: Names): Articles => {
	const articles: Articles = new Map();
	for (const name of names.filter((one) => /(?<!\p{L})ה/u.test(one))) {
		const { words } = hebrew(name);
		const stored = key(words);
		let spellings: string[][] = [[]];
		for (const word of words)
			spellings = spellings.flatMap((some) => bothWays(word).map((way) => some.concat(way)));
		for (const spelling of spellings.slice(1)) {
			const short = key(spelling);
			if (!known.partial.has(short) && !known.elsewhere.has(short))
				articles.set(short, (articles.get(short) ?? new Set()).add(stored));
		}
	}
	return articles;
};

export const withArticles = (articles: Articles, text: string): string | undefined => {
	const words = clean(text);
	const short = key(withoutTypes(words).filter((word) => word !== 'חוף'));
	const [stored, another] = articles.get(short) ?? [];
	if (stored === undefined || another !== undefined) return undefined;
	const whole = stored.split(' ');
	return words
		.map((word) => (!whole.includes(word) && whole.includes(`ה${word}`) ? `ה${word}` : word))
		.join(' ');
};
