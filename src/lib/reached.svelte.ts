import neighbourhoodsUrl from '#static/neighbourhoods.json?url&no-inline';
import { mapNames } from './map-names.ts';
import type { neighbourhoodSets, NeighbourhoodFile } from './sets.ts';
import type { StreetFile } from './streets.ts';

export type { Neighbourhood } from './sets.ts';

let sets: ReturnType<typeof neighbourhoodSets> | undefined = $state.raw();
let loading: Promise<void> | undefined;

const fetchSets = async (file: StreetFile) => {
	try {
		const [open, response] = await Promise.all([
			import('./sets.ts').then((module) => module.neighbourhoodSets),
			fetch(neighbourhoodsUrl)
		]);
		const places: NeighbourhoodFile = await response.json();
		sets = open(file, places);
	} catch {
		loading = undefined;
		dispatchEvent(new Event('vite:preloadError'));
	}
};

export const loadSets = (file: StreetFile) => (loading ??= fetchSets(file));

export const reachedBy = (named: number[]) =>
	(sets?.reached(named) ?? []).map((set) =>
		Object.assign(set, { map: mapNames.get(set.code) ?? set })
	);

export const newsOf = (named: number[], added: number[]) => sets?.news(named, added);
