import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { loadProgress, saveProgress, score } from './engine';
import {
	halfNamed,
	lazySets,
	neighbourhoodSets,
	type NeighbourhoodFile,
	type Sets,
	setsAfterGuess,
	type SetsState,
	setsState
} from './sets';
import { type Street, unpack } from './streets';

const file = unpack(
	JSON.parse(readFileSync(new URL('../../static/streets.json', import.meta.url), 'utf8'))
);
const places: NeighbourhoodFile = JSON.parse(
	readFileSync(new URL('../../static/neighbourhoods.json', import.meta.url), 'utf8')
);
const city = lazySets(file, places)();
const everyStreet = file.streets.map((street) => street.code);
const everyCode = places.label.map((_, index) => index + 1);
const numbered = file.streets.filter(({ he }) => /^\d+$/u.test(he)).map(({ code }) => code);

const codeOf = (name: string): number => {
	const index = places.en.indexOf(name);
	if (index === -1) throw new Error(`no neighbourhood ${name}`);
	return index + 1;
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

const smallSets = (members: number[][]) => {
	const streets = members.map((_, index): Street => ({
		code: index + 100,
		he: 'רחוב',
		en: [],
		km: 1,
		lines: []
	}));
	const label = Array.from({ length: Math.max(...members.flat()) }, (): [number, number] => [0, 0]);
	return lazySets(
		{ totalKm: streets.length, streetCount: streets.length, streets },
		{ he: [], en: [], map: {}, label, streets: members.join(';') }
	)();
};

test('the totals of the real neighbourhoods are the ones the data step reported', () => {
	expect(city.neighbourhoods.size).toBe(71);
	const totals = [...city.neighbourhoods].map(([code, streets]) => [streets.length, code]);
	expect(totals.toSorted(([a = 0], [b = 0]) => a - b).at(0)).toEqual([4, codeOf('Kiryat Shaul')]);
	expect(totals.toSorted(([a = 0], [b = 0]) => b - a).at(0)).toEqual([139, codeOf('Lev Tel Aviv')]);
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
	expect(inOrder(results.flatMap(({ half }) => codes(half)))).toEqual(everyCode);
	expect(inOrder(results.flatMap(({ complete }) => codes(complete)))).toEqual(everyCode);
	expect(state).toEqual(setsState(city, everyStreet));
	expect([...state.values()].filter((set) => set.complete)).toHaveLength(71);
});

test('one street can complete many neighbourhoods, the largest first', () => {
	const last = mostShared();
	const its = neighbourhoodsOf(last);
	expect(its).toHaveLength(17);
	const rest = everyStreet.filter((street) => street !== last);
	const { complete, half } = setsAfterGuess(city, setsState(city, rest), [last]);
	expect(inOrder(codes(complete))).toEqual(inOrder(its));
	expect(complete.map((set) => set.total)).toEqual(
		complete.map((set) => set.total).toSorted((a, b) => b - a)
	);
	expect(half).toEqual([]);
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

test('a saved run with every name but no numbered street loads with all 71 neighbourhoods complete', () => {
	const names = everyStreet.filter((code) => !numbered.includes(code));
	const saved = saveProgress({ named: names, beaches: [], hard: false });
	const { reached } = neighbourhoodSets(file, places);
	const loaded = reached(loadProgress(file, saved).named);
	expect(loaded.filter(({ complete }) => complete)).toHaveLength(71);
	expect(loaded).toEqual(reached(everyStreet));
	expect(loaded).toContainEqual(expect.objectContaining({ en: 'Neve Ofer', named: 26, total: 26 }));
});

test('numbered streets score for the city and move no neighbourhood', () => {
	expect(setsAfterGuess(city, setsState(city, []), numbered).changed).toEqual([]);
	const { named, total, km } = score(file, { named: numbered, beaches: [], hard: false });
	expect([named, total]).toEqual([370, 2445]);
	expect(km).toBeCloseTo(55.5, 1);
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

test('the changed sets run from the fewest streets left, then the smaller one', () => {
	const tied = smallSets([[1, 2], [1], [1], [1, 2], [2]]);
	expect(codes(setsAfterGuess(tied, setsState(tied, [101, 102]), [100]).changed)).toEqual([1, 2]);
	const equal = smallSets([[1, 2], [1, 2], [1], [1], [2]]);
	expect(codes(setsAfterGuess(equal, setsState(equal, [101, 102]), [100]).changed)).toEqual([2, 1]);
});

test('the list holds the half named and complete ones, from the closest to completion', () => {
	const sets = smallSets([[5], [5], [4], [4], [3], [3], [3], [2], [1], [6], [6], [6]]);
	expect(halfNamed(setsState(sets, [100, 102, 104, 105, 107, 109]))).toEqual([
		{ code: 2, named: 1, total: 1, half: true, complete: true },
		{ code: 3, named: 2, total: 3, half: true, complete: false },
		{ code: 4, named: 1, total: 2, half: true, complete: false },
		{ code: 5, named: 1, total: 2, half: true, complete: false }
	]);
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

test('a long neighbourhood name has a short one for the map, and the others keep theirs', () => {
	const { complete } = neighbourhoodSets(file, places).news([], everyStreet);
	const named = (code: number) => complete.find((set) => set.code === code);
	expect(named(30)).toMatchObject({
		he: 'הצפון הישן - החלק הצפוני',
		map: { he: 'הצפון הישן – צפון', en: 'Old North – north' }
	});
	expect(named(16)?.map).toEqual({ he: 'מעוז אביב', en: 'Maoz Aviv' });
});

test('files of different lengths give no sets and no crash', () => {
	const none = lazySets(file, { ...places, streets: places.streets.replace(/^.*?;/u, '') })();
	const state = setsState(none, everyStreet);
	expect(halfNamed(state)).toEqual([]);
	expect(setsAfterGuess(none, state, everyStreet).changed).toEqual([]);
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
