import type { Street } from './streets';

export type Spelled = Pick<Street, 'code' | 'he' | 'en'>;

const typeWords = new Set(
	'street st str boulevard blvd blv road rd avenue ave square sq lane alley path promenade highway kikar kikkar sderot sderoth derech derekh simtat rehov rechov shvil רחוב שדרות דרך סמטת כיכר'.split(
		' '
	)
);

const consonants: [string, string][] = [
	['B', 'b v w ב'],
	['K', 'ck ch kh k q c כ ך ק ח'],
	['S', 'sh ts tz s z ס ש צ ץ ז'],
	['T', 'th t ט ת'],
	['P', 'ph p f פ ף'],
	['G', 'g j ג'],
	['L', 'l ל'],
	['M', 'm מ ם'],
	['N', 'n נ ן'],
	['R', 'r ר'],
	['D', 'd ד'],
	['KS', 'x']
];

const sounds = new Map(
	consonants.flatMap(([sound, letters]) =>
		letters.split(' ').map((letter): [string, string] => [letter, sound])
	)
);

const vowels = new Map([
	['a', 'A'],
	['e', 'E'],
	['i', 'E'],
	['y', 'E'],
	['o', 'O'],
	['u', 'O'],
	['h', 'H']
]);

const squeeze = (key: string): string =>
	/([A-Z])\1|TS/u.test(key)
		? key
				.replaceAll(/([A-Z])\1+/gu, '$1')
				.replaceAll('TS', 'S')
				.replaceAll(/([A-Z])\1+/gu, '$1')
		: key;

const spell = (word: string, fine: boolean): string =>
	squeeze(
		word.replaceAll(
			/ck|ch|kh|sh|ts|tz|th|ph|[a-z]/gu,
			(part) => sounds.get(part) ?? (fine ? (vowels.get(part) ?? '') : '')
		)
	);

export const hasTypeWord = (text: string): boolean =>
	text
		.toLowerCase()
		.split(/[^\p{L}]+/u)
		.some((word) => typeWords.has(word));

export const hasLatin = (text: string): boolean => /[a-z]/iu.test(text);

const mixedCase = (name: string): boolean => /\p{Lu}/u.test(name) && /\p{Ll}/u.test(name);

export const englishName = (street: Street): string =>
	street.en.findLast(mixedCase) ??
	street.en
		.at(0)
		?.toLowerCase()
		.replaceAll(/(^|[\s("-])\p{Ll}/gu, (start) => start.toUpperCase()) ??
	street.he;

const englishWords = (text: string): string[] =>
	text
		.normalize('NFKD')
		.toLowerCase()
		.replaceAll(/\([^)]*\)?/gu, ' ')
		.replaceAll(/[\p{M}'`׳‘’]/gu, '')
		.replaceAll(/(^|[^a-z0-9])ha[^a-z0-9]+(?=[a-z0-9])/gu, '$1ha')
		.replaceAll('sch', 'sh')
		.replaceAll('tch', 'ch')
		.replaceAll(/(^|[^a-z0-9])zh/gu, '$1j')
		.split(/[^a-z0-9]+/u)
		.filter((word) => word !== '' && !typeWords.has(word));

const englishKey = (word: string): string => spell(word, false) || '_';

const comparisonForm = (word: string): string => spell(word, true);

export const guessKeys = (text: string): string[] =>
	englishWords(text).map((word) => englishKey(word));

const marked = (word: string): string =>
	(word.includes('ו') ? word.replaceAll(/וו|^ו|ו(?=י)|ו(?=ה$)|(?<=^ד)ו(?=ד$)/gu, 'B') : word)
		.replaceAll(/[גז]'/gu, 'G')
		.replaceAll(/[צץ]'/gu, 'K');

const hebrewKey = (word: string): string => {
	let spelled = '';
	for (const letter of word.includes('ו') || word.includes("'") ? marked(word) : word)
		spelled += sounds.get(letter) ?? (letter >= '0' && letter <= 'Z' ? letter : '');
	return squeeze(spelled) || '_';
};

const withoutHet = (word: string): string => hebrewKey(word.replaceAll('ח', 'ה'));

const notOwnCode = (street: Spelled): ((word: string) => boolean) => {
	const code = /[א-ת]/u.test(street.he) ? String(street.code) : '';
	return (word) => word !== code;
};

const englishNames = (street: Spelled): string[][] =>
	street.en
		.map((name) => englishWords(name).filter(notOwnCode(street)))
		.filter((name) => name.some((word) => hasLatin(word) || !/[א-ת]/u.test(street.he)));

const plain = (word: string) => word.replaceAll("'", '');

export type ConsonantNames = {
	hebrew: { words: string[]; optional: string[] }[];
	other: string[][];
};

export const consonantNames = (
	street: Spelled,
	lead: string,
	optional: string[]
): ConsonantNames => {
	const spoken = street.he
		.replaceAll('"', '')
		.split(/[^א-ת0-9']+/u)
		.filter((word) => word !== '' && !typeWords.has(word))
		.filter(notOwnCode(street));
	const ordered = [
		...spoken.filter((word) => plain(word) === lead),
		...spoken.filter((word) => plain(word) !== lead)
	];
	const spellings = street.he.includes('ח') ? [hebrewKey, withoutHet] : [hebrewKey];
	const english = englishNames(street).map((name) => name.map((word) => englishKey(word)));
	const glued = [...spellings.map((spelling) => spoken.map((word) => spelling(word))), ...english]
		.map((words) => squeeze(words.join('')))
		.filter((whole) => whole !== '');
	return {
		hebrew: spellings
			.filter(() => spoken.length > 0)
			.map((spelling) => ({
				words: ordered.map((word) => spelling(word)),
				optional: ordered
					.filter((word) => optional.includes(plain(word)))
					.map((word) => spelling(word))
			})),
		other: [...english, ...glued.map((whole) => [whole])]
	};
};

const hCost = 0.25;

const vowelCost = 0.5;

const allowed = [hCost, hCost, hCost, vowelCost, vowelCost, 1];

const soft = (letter: string): number => {
	if (letter === 'H') return hCost;
	return 'AEO'.includes(letter) ? vowelCost : 1;
};

const plainCost = (): number => 1;

const swap = (a: string, b: string, weight: (letter: string) => number): number => {
	if (a === b) return 0;
	if (a + b === 'HK' || a + b === 'KH') return hCost;
	return 'AEO'.includes(a) && 'AEO'.includes(b) ? vowelCost : Math.max(weight(a), weight(b));
};

const editDistance = (from: string, to: string, weight: (letter: string) => number): number => {
	let row = [0];
	for (const b of to) row.push((row.at(-1) ?? 0) + weight(b));
	for (const a of from) {
		const next = [(row[0] ?? 0) + weight(a)];
		for (const [at, b] of [...to].entries())
			next.push(
				Math.min(
					(row[at + 1] ?? 0) + weight(a),
					(next[at] ?? 0) + weight(b),
					(row[at] ?? 0) + swap(a, b, weight)
				)
			);
		row = next;
	}
	return row.at(-1) ?? 0;
};

const withoutArticle = (word: string): [string, number][] =>
	/^ha.{3}/u.test(word)
		? [
				[word, 0],
				[word.slice(2), 0.5]
			]
		: [[word, 0]];

const fineBetween = (word: string, stored: string): number =>
	Math.min(
		...withoutArticle(stored).map(([form]) =>
			editDistance(comparisonForm(word), comparisonForm(form), soft)
		)
	);

const rawBetween = (word: string, stored: string): number =>
	Math.min(
		...withoutArticle(stored).map(([form, cost]) => editDistance(word, form, plainCost) + cost)
	);

const distance = (
	guessed: string[],
	name: string[],
	between: (word: string, stored: string) => number
): number =>
	guessed.length <= name.length
		? guessed.reduce(
				(sum, word) => sum + Math.min(...name.map((stored) => between(word, stored))),
				0
			)
		: name.reduce(
				(sum, stored) => sum + Math.min(...guessed.map((word) => between(word, stored))),
				0
			);

const readings = (guessed: string[], name: string[]): [string[], string[]][] => [
	[guessed, name],
	[[guessed.join('')], [name.join('')]]
];

export const spellingGap = (text: string, places: Spelled[]): number =>
	Math.min(
		...places
			.flatMap((place) => englishNames(place))
			.flatMap((name) => readings(englishWords(text), name))
			.map(([words, name]) => distance(words, name, rawBetween))
	);

const crowd = 3;

export const secondCheck = <Place extends Spelled>(
	text: string,
	whole: Place[],
	part: Place[]
): Place[] => {
	const candidates = [...whole, ...part.filter((street) => !whole.includes(street))];
	const guessed = englishWords(text);
	const size = guessKeys(text).join('').length;
	const judged = candidates.flatMap((street) => {
		const pairs = englishNames(street).flatMap((name) => readings(guessed, name));
		if (pairs.length === 0) return size >= 3 ? [{ street, fine: 0, raw: 0 }] : [];
		const fine = Math.min(...pairs.map(([words, name]) => distance(words, name, fineBetween)));
		const raw = Math.min(...pairs.map(([words, name]) => distance(words, name, rawBetween)));
		return fine > hCost && !whole.includes(street) ? [] : [{ street, fine, raw }];
	});
	if (judged.length === 0) return [];
	const fine = Math.min(...judged.map((one) => one.fine));
	const closest = judged.filter((one) => one.fine === fine);
	const raw = Math.min(...closest.map((one) => one.raw));
	const nearest = closest.filter((one) => one.raw === raw).map((one) => one.street);
	const best = nearest.some((street) => whole.includes(street))
		? nearest.filter((street) => whole.includes(street))
		: nearest;
	const far = fine > (allowed[Math.min(size, 5)] ?? 0) || (size <= 1 && raw > 1);
	return far || new Set(best.map((street) => street.he)).size > crowd ? [] : best;
};
