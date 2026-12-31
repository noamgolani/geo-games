import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import Panel from './boards-panel.svelte';
import { contact, en, he } from './boards-strings.ts';

test('before an answer the panel names itself, says it is loading and offers nothing it cannot do', () => {
	const { body } = render(Panel);
	expect(body).toMatch(/<dialog[^>]* aria-labelledby="boards-title"/u);
	expect(body).toMatch(new RegExp(`<h2 id="boards-title"[^>]*>[^/]*${he.titles.join}`, 'u'));
	expect(body).toContain(he.lines.loading);
	expect(body).toMatch(new RegExp(`<button[^>]* disabled[^>]*>${he.start}</button>`, 'u'));
	expect(body).toContain(he.close);
	expect(body).not.toContain(he.erase.open);
	expect(body).not.toContain('<form');
});

test.each([
	['Hebrew', he, 'בלוח הזה משתתף אחד.', 'בלוח הזה 2 משתתפים.'],
	['English', en, 'This board has 1 member.', 'This board has 2 members.']
])('%s counts one member and several members in words', (_, words, one, two) => {
	expect([words.members(1), words.members(2)]).toEqual([one, two]);
});

test.each([
	['Hebrew', he, `״${he.erase.open}״`],
	['English', en, `“${en.erase.open}”`]
])(
	'%s privacy text names the delete button as it is written, and ends with the address alone',
	(_, words, button) => {
		expect(words.kept.filter((part) => part.includes(button))).toHaveLength(1);
		expect(words.kept.filter((part) => part.includes(contact))).toEqual([words.kept.at(-1)]);
		expect(words.kept.at(-1)?.endsWith(` ${contact}`)).toBe(true);
	}
);
