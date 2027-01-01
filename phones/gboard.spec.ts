import { expect, test } from 'vitest';
import { addHebrew, hasKey, nextLanguage, tapsFor, tapWord } from './gboard.ts';

const node = (
	label: string,
	bounds: string,
	id = '',
	app = 'com.google.android.inputmethod.latin'
) =>
	`<node index="0" text="" resource-id="${id}" package="${app}" content-desc="${label}" bounds="${bounds}" />`;

const keys = [
	node('q', '[0,1650][108,1780]'),
	node('I', '[400,1520][500,1640]'),
	node('i, alternates available', '[760,1650][860,1780]'),
	node('Delete', '[920,1960][1070,2090]'),
	node('Go', '[920,2110][1070,2250]', 'com.google.android.inputmethod.latin:id/key_pos_ime_action')
];

test('each letter is tapped in the middle of its key, not on a suggestion above the keys', () => {
	expect(tapsFor(keys.join(''), 'qi')).toEqual({
		letters: ['input tap 54 1715', 'input tap 810 1715'],
		enter: 'input tap 995 2180'
	});
});

test('a key that is not listed stops the run and shows what the dump holds', () => {
	const dump = [...keys, node('d', '[0,0][100,100]', '', 'com.android.chrome')].join('');
	expect(() => tapsFor(dump, 'qd')).toThrow(
		/keys: d\. It holds:[\s\S]*Delete \| \[920,1960\][\s\S]*com\.android\.chrome \| {2}\| d/u
	);
	expect(() => tapsFor('', 'q')).toThrow('keys: q Enter. It holds:\n0 characters');
});

const keyboard = (heard: number) => {
	const tapped: string[] = [];
	return {
		tapped,
		tap: (letter: string) => {
			tapped.push(letter);
			return Promise.resolve('');
		},
		held: () => Promise.resolve(tapped.slice(0, heard).join(''))
	};
};

test('each letter waits for the one before it', async () => {
	const all = keyboard(3);
	await expect(tapWord(all, 'diz', ['d', 'i', 'z'])).resolves.toMatch(/^d \d+ ms, i \d+ ms, z/u);
	expect(all.tapped).toEqual(['d', 'i', 'z']);
});

test('a lost letter is named and nothing is tapped after it', async () => {
	const deaf = keyboard(1);
	await expect(tapWord(deaf, 'diz', ['d', 'i', 'z'], 0)).rejects.toThrow(
		'letter 2 of "diz" (i), but the text box holds "d", not "di"'
	);
	expect(deaf.tapped).toEqual(['d', 'i']);
});

test('the Hebrew keys are told from the English ones, and the key between them is found', () => {
	const hebrew = node('ש', '[5,1808][112,1963]', 'key_pos_1_0');
	const next = node('Next language', '[272,2118][379,2274]', 'key_pos_switch_to_next_language');
	expect(hasKey(hebrew, 'ש')).toBe(true);
	expect(hasKey(next, 'ש')).toBe(false);
	expect(nextLanguage(hebrew + next)).toBe('input tap 326 2196');
	expect(() => nextLanguage(hebrew)).toThrow('no key for the next language');
});

test('Hebrew is added in the settings of Gboard, each button tapped once', async () => {
	const sent: string[] = [];
	const buttons = [
		['text', 'Languages'],
		['text', 'Add keyboard'],
		['content-desc', 'Search for a language'],
		['text', 'עברית'],
		['text', 'Done'],
		['content-desc', 'עברית, עברית']
	].map(([attribute, label]) => `<node index="0" ${attribute}="${label}" bounds="[0,0][2,2]" />`);
	const box = '<node index="0" resource-id="id/search_src_text" bounds="[0,0][2,2]" />';
	const screen = [...buttons, box].join('');
	await addHebrew({
		shell: (command) => {
			sent.push(command);
			return Promise.resolve('');
		},
		onScreen: (pattern) => Promise.resolve({ tap: `tap ${pattern.exec(screen)?.[1]}` })
	});
	expect(sent.slice(1)).toEqual([
		'tap Languages',
		'tap Add keyboard',
		'tap Search for a language',
		'input text Hebrew',
		'tap עברית',
		'tap Done'
	]);
});
