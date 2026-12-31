import { globSync, readFileSync } from 'node:fs';
import * as devalue from 'devalue';
import { expect, test } from 'vitest';
import { parse, stringify } from './history-state.ts';

test('the empty state SvelteKit keeps in the history is written and read as devalue does', () => {
	expect(stringify({})).toBe(devalue.stringify({}));
	expect(parse(devalue.stringify({}))).toEqual({});
});

test('nothing in the game needs more of devalue: no SvelteKit module, server data, form action or snapshot', () => {
	const files = globSync('src/**/*.{ts,js,svelte}', { exclude: ['src/**/*.spec.ts'] });
	expect(files).toContain('src/routes/+page.svelte');
	const needing = files.filter((file) =>
		/['"]\$app\/|export (?:const|let|(?:async )?function) (?:load|actions|snapshot|transport)\b/u.test(
			readFileSync(file, 'utf8')
		)
	);
	expect(needing).toEqual([]);
});
