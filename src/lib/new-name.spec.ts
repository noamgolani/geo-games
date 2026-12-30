import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { newName } from './new-name';
import { unpack } from './streets';

const cityStreets = unpack(
	JSON.parse(readFileSync(new URL('../../static/streets.json', import.meta.url), 'utf8'))
).streets;
const inCity = (name: string, zoom: number) => {
	const found = cityStreets.find(({ he }) => he === name);
	if (!found) throw new Error(`no street ${name}`);
	return newName(found, zoom);
};

test('the street just named has its name along it where it fits between corners, or level beside it', () => {
	expect(inCity('דיזנגוף', 14.9).geometry.type).toBe('LineString');
	expect(inCity('פלומר', 14.9)).toMatchObject({
		properties: { he: 'פלומר', anchor: 'top' },
		geometry: { type: 'Point' }
	});
	expect(inCity('קדש ברנע', 14.7)).toMatchObject({
		properties: { anchor: 'left' },
		geometry: { type: 'Point' }
	});
	expect(inCity('קדש ברנע', 16).geometry.type).toBe('LineString');
});
