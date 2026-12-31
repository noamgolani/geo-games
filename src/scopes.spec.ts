import { globSync, readFileSync } from 'node:fs';
import { compile } from 'svelte/compiler';
import { expect, test } from 'vitest';

const read = (file: string) => readFileSync(file, 'utf8');

const scopes = globSync('src/**/*.svelte').flatMap((filename) => {
	const found: string[] = [];
	const cssHash = ({ name }: { name: string }) => {
		const scope = name.replace('+', '');
		found.push(scope);
		return scope;
	};
	compile(read(filename), { filename, cssHash, generate: false });
	return found;
});

test('no two components with styles share a file name, which is their scope class', () => {
	expect(scopes).toContain('StreetMap');
	expect(scopes).toEqual([...new Set(scopes)]);
});

test('no plain class has the name of a scope class', () => {
	const clashes = globSync('src/**/*.{svelte,css,html}').flatMap((file) => {
		const text = read(file).replaceAll(/<script.*?<\/script>/gsu, '');
		return scopes
			.filter((scope) =>
				new RegExp(
					`(?:\\.|class:|class="[^"]*|class=\\{[^}]*)(?<![\\w-])${scope}(?![\\w-])`,
					'u'
				).test(text)
			)
			.map((scope) => `${file}: ${scope}`);
	});
	expect(clashes).toEqual([]);
});
