import { readFileSync } from 'node:fs';
import type { Page, Response } from '@playwright/test';
import { codesByStreet, type NeighbourhoodFile } from '../src/lib/sets';
import { unpack } from '../src/lib/streets';
import { settled } from './play';

export const { streets } = unpack(JSON.parse(readFileSync('static/streets.json', 'utf8')));
const places: NeighbourhoodFile = JSON.parse(readFileSync('static/neighbourhoods.json', 'utf8'));

const belongs = codesByStreet(places);

export const streetsOf = (codes: number[]) =>
	streets
		.filter((_, index) => belongs[index]?.some((code) => codes.includes(code)))
		.map((street) => street.code);

export const withNeighbourhoods = async (page: Page, load: () => Promise<Response | null>) => {
	const loaded = page.waitForResponse('**/neighbourhoods.*.json');
	await load();
	await loaded;
	await settled(page);
};

export const openWith = async (
	page: Page,
	named: number[],
	hard = false,
	beaches: number[] = []
) => {
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await page.addInitScript(
		([progress, mode]) => {
			localStorage.setItem('note', 'dismissed');
			if (localStorage.getItem('mode')) return;
			localStorage.setItem('mode', mode);
			localStorage.setItem(
				mode === 'hard' ? 'geo-games:hard-progress' : 'geo-games:progress',
				progress
			);
		},
		[JSON.stringify({ named, beaches }), hard ? 'hard' : 'normal'] as const
	);
	await withNeighbourhoods(page, () => page.goto('/'));
};
