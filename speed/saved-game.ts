import { readFile } from 'node:fs/promises';
import type { APIRequestContext } from '@playwright/test';
import { codesByStreet, type NeighbourhoodFile } from '../src/lib/sets.ts';
import { unpack } from '../src/lib/streets.ts';

export const guesses = ['דיזנגוף', 'אלנבי', 'רוטשילד', 'הירקון', 'אבן גבירול'];
export const touchingDizengoff = ['פרישמן', 'ארלוזורוב'];

export const savedGame = async (request: APIRequestContext, address: string) => {
	const response = await request.get(new URL('streets.json', address).href);
	const { streets } = unpack(await response.json());
	const named = streets
		.filter(({ he }) => ![...guesses, ...touchingDizengoff].some((word) => he.includes(word)))
		.slice(0, 2000)
		.map(({ code }) => code);
	return JSON.stringify({ named });
};

const readJson = async (path: string) => JSON.parse(await readFile(path, 'utf8'));

export const allBut = async (codes: number[], names: string[]) => {
	const { streets } = unpack(await readJson('static/streets.json'));
	const places: NeighbourhoodFile = await readJson('static/neighbourhoods.json');
	const belongs = codesByStreet(places);
	return streets
		.filter(
			(street, index) =>
				!names.includes(street.he) && belongs[index]?.some((code) => codes.includes(code))
		)
		.map((street) => street.code);
};

export const keep = (saved: string) => {
	try {
		localStorage.setItem('geo-games:progress', localStorage.getItem('geo-games:progress') ?? saved);
	} catch {}
};
