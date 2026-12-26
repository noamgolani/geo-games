import type { StreetFile } from './streets';

export type NeighbourhoodFile = {
	neighbourhoods: { code: number; he: string; en: string; label: [number, number] }[];
	streets: number[][];
};

export type Sets = {
	neighbourhoods: Map<number, number[]>;
	streets: Map<number, number[]>;
};

export type SetProgress = {
	code: number;
	named: number;
	total: number;
	half: boolean;
	complete: boolean;
};

export type SetsState = Map<number, SetProgress>;

export type SetsGuess = {
	changed: SetProgress[];
	half: SetProgress[];
	complete: SetProgress[];
	mention: SetProgress | undefined;
};

export type SetsSummary = { half: number; complete: number };

export const numberedStreetsCount = true;

export const halfShare = 0.5;

const setsOf = (file: StreetFile, places: NeighbourhoodFile, numbered: boolean): Sets => {
	const sets: Sets = { neighbourhoods: new Map(), streets: new Map() };
	if (file.streets.length !== places.streets.length) return sets;
	const members = new Map(places.neighbourhoods.map(({ code }) => [code, [] as number[]]));
	for (const [index, street] of file.streets.entries()) {
		if (!numbered && /^\d+$/u.test(street.he)) continue;
		const codes = (places.streets[index] ?? []).filter((code) => members.has(code));
		sets.streets.set(street.code, codes);
		for (const code of codes) members.get(code)?.push(street.code);
	}
	for (const [code, streets] of members)
		if (streets.length > 0) sets.neighbourhoods.set(code, streets);
	return sets;
};

export const lazySets = (
	file: StreetFile,
	places: NeighbourhoodFile,
	numbered = numberedStreetsCount
): (() => Sets) => {
	let built: Sets | undefined;
	return () => (built ??= setsOf(file, places, numbered));
};

const progressOf = (code: number, named: number, total: number): SetProgress => ({
	code,
	named,
	total,
	half: named >= total * halfShare,
	complete: named === total
});

const left = ({ named, total }: SetProgress): number => total - named;

export const setsAfterGuess = (sets: Sets, before: SetsState, added: number[]): SetsGuess => {
	const gained = new Map<number, number>();
	for (const street of added)
		for (const code of sets.streets.get(street) ?? [])
			gained.set(code, (gained.get(code) ?? 0) + 1);
	const changed = [...gained]
		.flatMap(([code, more]) => {
			const was = before.get(code);
			return was ? [progressOf(code, was.named + more, was.total)] : [];
		})
		.toSorted((a, b) => left(a) - left(b) || a.total - b.total || a.code - b.code);
	const complete = changed
		.filter((set) => set.complete)
		.toSorted((a, b) => b.total - a.total || a.code - b.code);
	return {
		changed,
		half: changed.filter((set) => set.half && !set.complete && !before.get(set.code)?.half),
		complete,
		mention: complete[0] ?? changed.find((set) => set.half)
	};
};

export const setsState = (sets: Sets, named: number[]): SetsState => {
	const state: SetsState = new Map();
	for (const [code, streets] of sets.neighbourhoods)
		state.set(code, progressOf(code, 0, streets.length));
	for (const set of setsAfterGuess(sets, state, named).changed) state.set(set.code, set);
	return state;
};

export const setsList = (state: SetsState): SetProgress[] => {
	const all = [...state.values()];
	return [
		...all
			.filter((set) => set.named > 0)
			.toSorted((a, b) => left(a) - left(b) || b.named / b.total - a.named / a.total),
		...all.filter((set) => set.named === 0)
	];
};

export const setsSummary = (state: SetsState): SetsSummary => {
	const all = [...state.values()];
	return {
		half: all.filter((set) => set.half && !set.complete).length,
		complete: all.filter((set) => set.complete).length
	};
};

export type Neighbourhood = SetProgress & NeighbourhoodFile['neighbourhoods'][number];

export const neighbourhoodSets = (file: StreetFile, places: NeighbourhoodFile) => {
	const sets = lazySets(file, places);
	const byCode = new Map(places.neighbourhoods.map((place) => [place.code, place]));
	const placed = (list: SetProgress[]): Neighbourhood[] =>
		list.flatMap((set) => {
			const place = byCode.get(set.code);
			return place ? [{ ...place, ...set }] : [];
		});
	return {
		reached: (named: number[]) =>
			placed(setsList(setsState(sets(), named)).filter((set) => set.half)),
		news: (named: number[], added: number[]) => {
			const { half, complete } = setsAfterGuess(sets(), setsState(sets(), named), added);
			return { half: placed(half), complete: placed(complete) };
		}
	};
};
