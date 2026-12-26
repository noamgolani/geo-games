import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { guess, loadProgress, matcher, newProgress, reveal, saveProgress } from './engine';
import {
	lazySets,
	neighbourhoodSets,
	type NeighbourhoodFile,
	type Sets,
	setsAfterGuess,
	setsList,
	type SetsState,
	setsState,
	setsSummary
} from './sets';
import type { Street, StreetFile } from './streets';

const file: StreetFile = JSON.parse(
	readFileSync(new URL('../../static/streets.json', import.meta.url), 'utf8')
);
const places: NeighbourhoodFile = JSON.parse(
	readFileSync(new URL('../../static/neighbourhoods.json', import.meta.url), 'utf8')
);
const city = lazySets(file, places, true)();
const everyStreet = file.streets.map((street) => street.code);

const codeOf = (name: string): number => {
	const found = places.neighbourhoods.find((place) => place.en === name);
	if (!found) throw new Error(`no neighbourhood ${name}`);
	return found.code;
};

const membersOf = (sets: Sets, code: number): number[] => sets.neighbourhoods.get(code) ?? [];

const play = (sets: Sets, state: SetsState, added: number[]) => {
	const result = setsAfterGuess(sets, state, added);
	for (const set of result.changed) state.set(set.code, set);
	return result;
};

const codes = (list: { code: number }[]) => list.map(({ code }) => code);

const inOrder = (list: number[]) => list.toSorted((a, b) => a - b);

const firstStreetOf = (sets: Sets, code: number): number => membersOf(sets, code)[0] ?? 0;

const neighbourhoodsOf = (street: number): number[] => city.streets.get(street) ?? [];

const mostShared = (): number =>
	everyStreet.reduce((most, street) =>
		neighbourhoodsOf(street).length > neighbourhoodsOf(most).length ? street : most
	);

const small = (members: number[][], names: string[] = []) => {
	const streets = members.map((_, index): Street => {
		const he = names[index] ?? 'רחוב';
		return { code: index + 100, he, en: [], type: 'רחוב', km: 1, lines: [] };
	});
	const neighbourhoods = [...new Set(members.flat())]
		.toSorted((a, b) => a - b)
		.map((code) => ({ code, he: '', en: '', label: [0, 0] as [number, number] }));
	return {
		file: { totalKm: streets.length, streetCount: streets.length, streets },
		places: { neighbourhoods, streets: members }
	};
};

const smallSets = (members: number[][]) => {
	const input = small(members);
	return lazySets(input.file, input.places)();
};

test('the totals of the real neighbourhoods are the ones the data step reported', () => {
	expect(city.neighbourhoods.size).toBe(71);
	const totals = [...city.neighbourhoods].map(([code, streets]) => [streets.length, code]);
	expect(totals.toSorted(([a = 0], [b = 0]) => a - b).at(0)).toEqual([5, codeOf('Maoz Aviv')]);
	expect(totals.toSorted(([a = 0], [b = 0]) => b - a).at(0)).toEqual([142, codeOf('Lev Tel Aviv')]);
});

test('HaCarmel street advances each of its three neighbourhoods', () => {
	const { changed } = setsAfterGuess(city, setsState(city, []), [9]);
	expect(inOrder(codes(changed))).toEqual(
		['Lev Tel Aviv', 'Kerem HaTeimanim', 'Neve Tzedek'].map((name) => codeOf(name))
	);
	expect(changed.map((set) => set.named)).toEqual([1, 1, 1]);
});

test('Maoz Aviv reaches half at its third street and completes at its fifth', () => {
	const maoz = codeOf('Maoz Aviv');
	const state = setsState(city, []);
	const results = membersOf(city, maoz).map((street) => play(city, state, [street]));
	expect(results.map(({ half }) => codes(half).includes(maoz))).toEqual([
		false,
		false,
		true,
		false,
		false
	]);
	expect(results.map(({ complete }) => codes(complete).includes(maoz))).toEqual([
		false,
		false,
		false,
		false,
		true
	]);
});

test('over a whole game half and complete fire once per neighbourhood, and the state is that of a fresh load', () => {
	const state = setsState(city, []);
	const results = everyStreet.map((street) => play(city, state, [street]));
	const all = places.neighbourhoods.map(({ code }) => code);
	expect(inOrder(results.flatMap(({ half }) => codes(half)))).toEqual(all);
	expect(inOrder(results.flatMap(({ complete }) => codes(complete)))).toEqual(all);
	expect(state).toEqual(setsState(city, everyStreet));
	expect(setsSummary(state)).toEqual({ half: 0, complete: 71 });
});

test('one street can complete many neighbourhoods, the largest first', () => {
	const last = mostShared();
	const its = neighbourhoodsOf(last);
	expect(its).toHaveLength(17);
	const rest = everyStreet.filter((street) => street !== last);
	const { complete, half, mention } = setsAfterGuess(city, setsState(city, rest), [last]);
	expect(inOrder(codes(complete))).toEqual(inOrder(its));
	expect(complete.map((set) => set.total)).toEqual(
		complete.map((set) => set.total).toSorted((a, b) => b - a)
	);
	expect(half).toEqual([]);
	expect(mention).toEqual(complete[0]);
});

test('a guess that goes from below half to all of a neighbourhood only completes it', () => {
	const { half, complete } = setsAfterGuess(
		smallSets([[1], [1], [1]]),
		new Map([[1, { code: 1, named: 1, total: 3, half: false, complete: false }]]),
		[101, 102]
	);
	expect(half).toEqual([]);
	expect(codes(complete)).toEqual([1]);
});

test('a saved game loads with its sets, and they do not fire again', () => {
	const maoz = codeOf('Maoz Aviv');
	const saved = saveProgress({
		named: membersOf(city, maoz),
		beaches: [],
		ended: false,
		hard: false
	});
	const state = setsState(city, loadProgress(file, saved).named);
	expect(state.get(maoz)).toEqual({ code: maoz, named: 5, total: 5, half: true, complete: true });
	const others = everyStreet.filter((street) => !membersOf(city, maoz).includes(street));
	const results = others.map((street) => play(city, state, [street]));
	expect(results.flatMap(({ half, complete }) => codes([...half, ...complete]))).not.toContain(
		maoz
	);
});

test('after the reveal a guess changes nothing', () => {
	const lookup = matcher(file);
	const { added, progress } = guess(lookup, reveal(newProgress()), 'דיזנגוף');
	const state = setsState(city, progress.named);
	expect(setsAfterGuess(city, state, added)).toEqual({
		changed: [],
		half: [],
		complete: [],
		mention: undefined
	});
	expect(setsSummary(state)).toEqual({ half: 0, complete: 0 });
});

test('a guess reads only the neighbourhoods of its own street', () => {
	const street = firstStreetOf(city, codeOf('Maoz Aviv'));
	const its = neighbourhoodsOf(street);
	const before = setsState(city, []);
	const onlyIts: SetsState = new Map([...before].filter(([code]) => its.includes(code)));
	const onlyStreet: Sets = { neighbourhoods: new Map(), streets: new Map([[street, its]]) };
	expect(setsAfterGuess(onlyStreet, onlyIts, [street])).toEqual(
		setsAfterGuess(city, before, [street])
	);
});

test('nothing is mentioned below half, then the set with the fewest left, then the smaller one', () => {
	const sets = smallSets([[1, 2, 3], [1, 2, 3], [1, 2], [1, 2], [1], [1], [2, 3], [3], [3], [3]]);
	const state = setsState(sets, []);
	expect(play(sets, state, [100]).mention).toBeUndefined();
	expect(play(sets, state, [102]).mention).toBeUndefined();
	expect(play(sets, state, [103]).mention).toMatchObject({ code: 2, named: 3, total: 5 });
	expect(play(sets, state, [101]).mention).toMatchObject({ code: 2, named: 4, total: 5 });
	const tied = smallSets([[1, 2], [1], [1], [1, 2], [2]]);
	expect(setsAfterGuess(tied, setsState(tied, [101, 102]), [100]).mention).toMatchObject({
		code: 1,
		named: 3,
		total: 4
	});
	const equal = smallSets([[1, 2], [1, 2], [1], [1], [2]]);
	expect(setsAfterGuess(equal, setsState(equal, [101, 102]), [100]).mention).toMatchObject({
		code: 2,
		named: 2,
		total: 3
	});
});

test('a completion is mentioned before any progress', () => {
	const sets = smallSets([[1, 2], [1], [1]]);
	expect(setsAfterGuess(sets, setsState(sets, [101]), [100]).mention).toMatchObject({
		code: 2,
		complete: true
	});
});

test('the list runs from the closest to completion to the untouched, which keep the municipal order', () => {
	const sets = smallSets([[5], [5], [4], [4], [3], [3], [3], [2], [1]]);
	expect(setsList(setsState(sets, [100, 102, 104, 105]))).toEqual([
		{ code: 3, named: 2, total: 3, half: true, complete: false },
		{ code: 4, named: 1, total: 2, half: true, complete: false },
		{ code: 5, named: 1, total: 2, half: true, complete: false },
		{ code: 1, named: 0, total: 1, half: false, complete: false },
		{ code: 2, named: 0, total: 1, half: false, complete: false }
	]);
	expect(setsSummary(setsState(sets, [100, 107]))).toEqual({ half: 1, complete: 1 });
});

test('with numbered streets off they are neither required nor counted', () => {
	const input = small([[1], [1], [1], [2]], ['דיזנגוף', '3813 וולובלסקי 2', '1234', '5678']);
	const on = lazySets(input.file, input.places, true)();
	const off = lazySets(input.file, input.places, false)();
	expect(setsState(on, [100, 101]).get(1)).toMatchObject({ named: 2, total: 3, complete: false });
	expect(setsState(off, [100, 101]).get(1)).toMatchObject({ named: 2, total: 2, complete: true });
	expect(setsState(off, []).has(2)).toBe(false);
	expect(setsAfterGuess(off, setsState(off, [100]), [102]).changed).toEqual([]);
	const real = lazySets(file, places, false)();
	expect(membersOf(real, codeOf('Lev Tel Aviv'))).toHaveLength(139);
	expect(real.streets.size).toBe(everyStreet.length - 370);
});

test('the page gets each reached neighbourhood with its name and place, and the news of one guess', () => {
	const { reached, news } = neighbourhoodSets(file, places);
	const maoz = membersOf(city, codeOf('Maoz Aviv'));
	expect(reached([])).toEqual([]);
	expect(reached(maoz.slice(0, 2)).map(({ en }) => en)).not.toContain('Maoz Aviv');
	expect(reached(maoz.slice(0, 3))).toContainEqual(
		expect.objectContaining({
			en: 'Maoz Aviv',
			he: 'מעוז אביב',
			named: 3,
			total: 5,
			complete: false
		})
	);
	expect(news(maoz.slice(0, 4), maoz.slice(4)).complete).toEqual([
		expect.objectContaining({ en: 'Maoz Aviv', label: [34.8139, 32.1114], complete: true })
	]);
});

test('files of different lengths give no sets and no crash', () => {
	const none = lazySets(file, { ...places, streets: places.streets.slice(1) })();
	const state = setsState(none, everyStreet);
	expect(setsList(state)).toEqual([]);
	expect(setsSummary(state)).toEqual({ half: 0, complete: 0 });
	expect(setsAfterGuess(none, state, everyStreet).mention).toBeUndefined();
});

test('the index of the real files is built once, in under 5 ms', () => {
	const lazy = lazySets(file, places);
	expect(lazy()).toBe(lazy());
	const times = Array.from({ length: 20 }, () => {
		const start = performance.now();
		lazySets(file, places)();
		return performance.now() - start;
	});
	expect(Math.min(...times)).toBeLessThan(5);
});
