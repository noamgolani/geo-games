import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { guess, matcher, newProgress } from './engine';
import type { StreetFile } from './streets';

const city: StreetFile = JSON.parse(readFileSync('static/streets.json', 'utf8'));
const lookup = matcher(city);
const codes = (text: string) => guess(lookup, newProgress(), text).matched;
const carrying = (he: string) =>
	city.streets.filter((street) => street.he === he).map((street) => street.code);
const others = city.streets.flatMap(({ he, heAlt = [] }) =>
	heAlt.map((text): [string, string] => [text, he])
);

test('every other Hebrew name names exactly the streets that carry its stored name', () => {
	expect(others.length).toBeGreaterThan(60);
	expect(others.filter(([text, he]) => codes(text).join() !== carrying(he).join())).toEqual([]);
});

test.each([
	['קיבוץ גלויות', 'קבוץ גלויות'],
	['קריית שאול', 'קרית שאול'],
	['נווה צדק', 'נוה צדק'],
	['העלייה השנייה', 'העליה השניה'],
	['התקווה', 'התקוה'],
	["ר' יהודה חסיד", 'רבי יהודה חסיד']
])('the everyday spelling %s names exactly %s', (text, stored) => {
	expect(carrying(stored)).not.toEqual([]);
	expect(codes(text)).toEqual(carrying(stored));
});

test.each(['ככר', 'סימטת', 'שדרת'])(
	'%s before a name changes no answer in the whole real city',
	(type) => {
		const changed = city.streets.filter(
			({ he }) => codes(`${type} ${he}`).join() !== codes(he).join()
		);
		expect(changed).toEqual([]);
	}
);
