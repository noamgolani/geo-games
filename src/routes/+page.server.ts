import { readFile } from 'node:fs/promises';
import { beachesIn } from '#lib/beaches.ts';

export const load = async () => ({
	beaches: beachesIn(JSON.parse(await readFile('static/places.json', 'utf8')))
});
