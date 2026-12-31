import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { beachesIn } from './beaches';
import { answer, guess, matcher, newProgress, score, unpack } from './engine';
import { foundIn, gardens, placeLabels, placesIn, withGardens } from './gardens';
import { shores, unpackPlaces } from './places';

const read = (name: string) =>
	JSON.parse(readFileSync(new URL(`../../static/${name}`, import.meta.url), 'utf8'));
const file = unpack(read('streets.json'));
const places = unpackPlaces(read('places.json'));
const all = withGardens(beachesIn(places));
const lookup = matcher(file, all);

const named = (text: string) => {
	const result = guess(lookup, newProgress(), text);
	return [
		answer(result),
		result.added.map((code) => file.streets.find((street) => street.code === code)?.he),
		result.beaches.added
	];
};

test('a full garden name names the garden, and a name shared with a street names both', () => {
	expect(named('פארק הירקון')).toEqual(['beach', [], [2825]]);
	expect(named('Yarkon Park')).toEqual(['beach', [], [2825]]);
	expect(named('הירקון')).toEqual(['found', ['הירקון'], [2825]]);
	expect(named('גן מאיר')).toEqual(['found', ['גן מאיר'], [231]]);
	expect(named("גן צ'רלס קלור")).toEqual(['beach', [], [337]]);
	expect(named("חוף צ'רלס קלור")).toEqual(['beach', [], [11]]);
});

test('a garden leaves the kilometres and the shore count alone', () => {
	const { progress } = guess(lookup, newProgress(), 'פארק הירקון');
	expect(score(file, progress).km).toBe(0);
	const { shore, total, gardens: found } = foundIn(progress.beaches, all);
	expect([shore, total, found]).toEqual([[], 27, 1]);
});

test('every garden has its own green, and its name gives way only while a neighbourhood of the same name is drawn', () => {
	const lawns = placesIn(places, shores(places).parks);
	for (const { code, pieces } of gardens)
		expect(lawns.find(({ id }) => id === code)?.geometry.coordinates.flat()).toHaveLength(
			pieces.length
		);
	const labels = (drawn: string[]) => placeLabels(lawns, new Set([2825, 4]), false, drawn);
	expect(labels([]).map(({ properties }) => properties)).toEqual([
		{ beach: 'גורדון' },
		{ garden: 'פארק הירקון', large: true }
	]);
	expect(labels(['בבלי', 'פארק הירקון'])).toHaveLength(1);
});
