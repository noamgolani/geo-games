import type { StreetFile } from './streets';

export type NeighbourhoodFile = {
	codes: number[];
	he: string[];
	en: string[];
	map: Record<string, { he: string; en: string }>;
	label: [number, number][];
	streets: string;
};

export const codesByStreet = ({ streets }: Pick<NeighbourhoodFile, 'streets'>) =>
	streets.split(';').map((codes) => codes.split(',').map(Number));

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
};

export const halfShare = 0.5;

const setsOf = (file: StreetFile, places: NeighbourhoodFile): Sets => {
	const sets: Sets = { neighbourhoods: new Map(), streets: new Map() };
	const belongs = codesByStreet(places);
	if (file.streets.length !== belongs.length) return sets;
	const members = new Map(places.codes.map((code) => [code, [] as number[]]));
	for (const [index, street] of file.streets.entries()) {
		const codes = (belongs[index] ?? []).filter((code) => members.has(code));
		sets.streets.set(street.code, codes);
		for (const code of codes) members.get(code)?.push(street.code);
	}
	for (const [code, streets] of members)
		if (streets.length > 0) sets.neighbourhoods.set(code, streets);
	return sets;
};

export const lazySets = (file: StreetFile, places: NeighbourhoodFile): (() => Sets) => {
	let built: Sets | undefined;
	return () => (built ??= setsOf(file, places));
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
	const changed = [...before.values()]
		.filter(({ code }) => gained.has(code))
		.map(({ code, named, total }) => progressOf(code, named + (gained.get(code) ?? 0), total))
		.toSorted((a, b) => left(a) - left(b) || a.total - b.total || a.code - b.code);
	return {
		changed,
		half: changed.filter((set) => set.half && !set.complete && !before.get(set.code)?.half),
		complete: changed
			.filter((set) => set.complete)
			.toSorted((a, b) => b.total - a.total || a.code - b.code)
	};
};

export const setsState = (sets: Sets, named: number[]): SetsState => {
	const state: SetsState = new Map();
	for (const [code, streets] of sets.neighbourhoods)
		state.set(code, progressOf(code, 0, streets.length));
	for (const set of setsAfterGuess(sets, state, named).changed) state.set(set.code, set);
	return state;
};

export const halfNamed = (state: SetsState): SetProgress[] =>
	[...state.values()]
		.filter((set) => set.half)
		.toSorted((a, b) => left(a) - left(b) || b.named / b.total - a.named / a.total);

export type Neighbourhood = SetProgress & {
	he: string;
	en: string;
	map: { he: string; en: string };
	label: [number, number];
};

export const neighbourhoodSets = (file: StreetFile, places: NeighbourhoodFile) => {
	const sets = lazySets(file, places);
	const placed = (list: SetProgress[]): Neighbourhood[] =>
		list.map((set) => {
			const at = places.codes.indexOf(set.code);
			const full = { he: places.he[at] ?? '', en: places.en[at] ?? '' };
			return {
				...set,
				...full,
				map: places.map[set.code] ?? full,
				label: places.label[at] ?? [0, 0]
			};
		});
	return {
		reached: (named: number[]) => placed(halfNamed(setsState(sets(), named))),
		news: (named: number[], added: number[]) => {
			const { half, complete } = setsAfterGuess(sets(), setsState(sets(), named), added);
			return { half: placed(half), complete: placed(complete) };
		}
	};
};
