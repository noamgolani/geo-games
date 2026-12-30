import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { en, he } from '../src/lib/strings.ts';

test('the built page holds the how to play note in both languages before any script runs', () => {
	const page = readFileSync('build/index.html', 'utf8');
	const note = /<aside class="note.*?<\/aside>/su.exec(page)?.[0];
	expect(note).toContain(he.how_to_play);
	expect(note).toContain(en.how_to_play);
});
