import { globSync, readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { cacheFaults } from '../tools/cache-faults.ts';

test('the built site gives a long cache to hashed files only, and a missing one is a 404', () => {
	const files = globSync('build/**/*.*').map((file) =>
		file.replace(/^build/u, '').replace(/\/index\.html$/u, '/')
	);
	expect(files).toEqual(expect.arrayContaining(['/', '/404.html']));
	for (const name of ['streets', 'places', 'areas', 'neighbourhoods', 'landmarks', 'trees'])
		expect(files).toContainEqual(
			expect.stringMatching(new RegExp(`^/_app/immutable/assets/${name}\\.[\\w-]{8}\\.json$`, 'u'))
		);
	expect(files.filter((file) => file.startsWith('/_app/immutable/')).length).toBeGreaterThan(20);
	expect(cacheFaults(readFileSync('build/_headers', 'utf8'), files)).toEqual([]);
});
