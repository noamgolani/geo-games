import { readFile } from 'node:fs/promises';
import { beachesIn, packBeaches } from '#lib/beaches.ts';

export const prerender = true;

export const load = async () => ({
	beaches: packBeaches(beachesIn(JSON.parse(await readFile('static/places.json', 'utf8'))))
});
