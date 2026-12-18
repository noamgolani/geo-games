import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';

const script = join(import.meta.dirname, 'no-comments.ts');

function lint(files: Record<string, string>) {
	const dir = mkdtempSync(join(tmpdir(), 'no-comments-'));
	for (const [name, text] of Object.entries(files)) writeFileSync(join(dir, name), text);
	const run = spawnSync(
		process.execPath,
		['--disable-warning=ExperimentalWarning', script, ...Object.keys(files)],
		{ cwd: dir, encoding: 'utf8' }
	);
	return [run.status, run.stderr.trim().split('\n')];
}

const comment = (line: string) =>
	`${line}: comments are not allowed. Say it in the code instead, with a clearer name or a test. Record a known shortcut as a Linear ticket.`;
const silencing = (line: string) =>
	`${line}: lint-silencing comments are not allowed. Fix the code, or switch the rule off for the whole file in the lint config.`;

it('names the file and line of every comment in TypeScript, JavaScript, Svelte and CSS', () => {
	expect(
		lint({
			'a.ts': [
				"const s = '// no'; const t = `/* no */`; const r = /a\\/\\/b/u;",
				'/** doc */',
				'export function f(a: number /* in */) {',
				'\treturn [a, s, t, r]; // end',
				'}',
				'// last'
			].join('\n'),
			'b.config.js': 'export default {}; // why',
			'C.svelte': [
				'<script lang="ts">',
				'\t// script',
				'\tlet x = $state(1);',
				'</script>',
				'<!-- markup -->',
				'{#if x}',
				'\t<p>{x /* expression */}<!-- nested --></p>',
				'{/if}',
				'<style>',
				'\t/* style */',
				'\tp {',
				'\t\tcolor: red;',
				'\t}',
				'</style>'
			].join('\n'),
			'd.css': 'p {\n\tcolor: red; /* why */\n}'
		})
	).toEqual([
		1,
		[
			comment('a.ts:2'),
			comment('a.ts:3'),
			comment('a.ts:4'),
			comment('a.ts:6'),
			comment('b.config.js:1'),
			comment('C.svelte:2'),
			comment('C.svelte:5'),
			comment('C.svelte:7'),
			comment('C.svelte:7'),
			comment('C.svelte:10'),
			comment('d.css:2')
		]
	]);
});

it('tells the author how to replace lint-silencing comments', () => {
	expect(
		lint({
			'a.ts': [
				'// eslint-disable-next-line',
				'/* oxlint-disable */',
				'// @ts-expect-error',
				'// @ts-ignore',
				'export const a = 1;'
			].join('\n'),
			'B.svelte': '<!-- svelte-ignore a11y_autofocus -->\n<input autofocus />',
			'c.css': '/* stylelint-disable */\np {\n\tcolor: red;\n}'
		})
	).toEqual([
		1,
		[
			silencing('a.ts:1'),
			silencing('a.ts:2'),
			silencing('a.ts:3'),
			silencing('a.ts:4'),
			silencing('B.svelte:1'),
			silencing('c.css:1')
		]
	]);
});

it('passes files without comments and skips other file types', () => {
	expect(
		lint({ 'a.ts': "export const url = 'https://example.com';", 'b.md': '<!-- note -->' })
	).toEqual([0, ['']]);
});
