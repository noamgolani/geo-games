import { globSync, readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { cacheFaults } from '../tools/cache-faults.ts';

test('the built site gives a long cache to hashed files only, and a missing one is a 404', () => {
	const files = globSync('build/**/*.*').map((file) =>
		file.replace(/^build/u, '').replace(/\/index\.html$/u, '/')
	);
	expect(files).toEqual(
		expect.arrayContaining(['/', '/streets.json', '/places.json', '/landmarks.json'])
	);
	expect(files).toContain('/_app/404.html');
	expect(files.filter((file) => file.startsWith('/_app/immutable/')).length).toBeGreaterThan(20);
	expect(cacheFaults(readFileSync('build/_headers', 'utf8'), files)).toEqual([]);
});
