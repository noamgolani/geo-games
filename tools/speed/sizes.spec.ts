import { expect, it } from 'vitest';
import { checkSizes, firstLoadLengths, groupSizes } from './sizes.ts';

const file = (path: string, bytes: number, text = '') => ({
	path,
	bytes,
	text,
	length: bytes
});

const page = 'Page, styles and the rest';

it('puts every built file in one group and leaves later scripts out of the first load', () => {
	const sizes = groupSizes([
		file('index.html', 1, '<link href="./_app/immutable/chunks/game.js">'),
		file('_app/immutable/chunks/game.js', 10),
		file('_app/immutable/chunks/map.js', 100, 'maplibregl-canvas'),
		file('_app/immutable/workers/worker.js', 200),
		file('_app/immutable/chunks/share.js', 1000),
		file('_app/immutable/assets/style.css', 2, '.maplibregl-canvas'),
		file('_app/immutable/assets/hebrew.woff2', 20),
		file('_app/immutable/assets/streets.4rNlPuHW.json', 30),
		file('_app/immutable/assets/places.Cq9tVFAz.json', 40),
		file('_app/immutable/assets/areas.VgnMKZMg.json', 50),
		file('_app/immutable/assets/landmarks.Fo8zl5uN.json', 4),
		file('streets.json', 6000),
		file('language.js', 7000),
		file('map-licences.txt', 8000),
		file('_app/version.json', 5000)
	]);
	expect(Object.fromEntries(sizes)).toStrictEqual({
		'First load, total': 457,
		'Page, styles and the rest': 7,
		'App scripts': 10,
		'Map library and worker': 300,
		'Scripts loaded later': 1000,
		Fonts: 20,
		'streets.json': 30,
		'places.json': 40,
		'areas.json': 50
	});
});

it('fails a group that is over its limit, has no limit, or matched no file', () => {
	const rows = checkSizes(new Map(Object.entries({ at: 5, over: 6, unlimited: 1 })), {
		at: 5,
		over: 5,
		gone: 5
	});
	expect(rows.map(({ group, within }) => [group, within])).toStrictEqual([
		['at', true],
		['over', false],
		['gone', false],
		['unlimited', false]
	]);
});

it('leaves out a stylesheet that is written into the page, and counts one that is linked', () => {
	const sheet = file('_app/immutable/assets/style.css', 10);
	const link = '<link href="./_app/immutable/assets/style.css" rel="stylesheet"';
	expect(groupSizes([file('index.html', 1, `${link} disabled>`), sheet]).get(page)).toBe(1);
	expect(groupSizes([file('index.html', 1, `${link}>`), sheet]).get(page)).toBe(11);
});

it('counts board code on its own, outside the first load, unless the page loads it at the start', () => {
	const code = file('_app/immutable/chunks/boards.js', 5, 'fetch(`/api/boards`)');
	const apart = groupSizes([file('index.html', 1), code]);
	expect([apart.get('Boards'), apart.get('First load, total')]).toEqual([5, 1]);
	const early = groupSizes([file('index.html', 1, code.path), code]);
	expect([early.get('Boards'), early.get('First load, total')]).toEqual([undefined, 6]);
});

it('lets boards change the file names of the first load, but not add one byte to it', () => {
	const site = (name: string, bytes: number, length: number) => [
		{ ...file('index.html', 1, `<link href="./_app/immutable/chunks/${name}.js">`), length: 50 },
		{ ...file(`_app/immutable/chunks/${name}.js`, bytes), length }
	];
	const without = Object.fromEntries(firstLoadLengths(site('Zt-jN2D-', 100, 300)));
	const later = [
		{ ...file('_app/immutable/chunks/share.js', 9), length: 9 },
		{ ...file('_app/immutable/chunks/boards.js', 9, '/api/boards'), length: 9 }
	];
	const grown = (length: number) =>
		checkSizes(firstLoadLengths([...site('lO_ZXD-P', 118, length), ...later]), without)
			.filter(({ within }) => !within)
			.map(({ group }) => group);
	expect(grown(300)).toEqual([]);
	expect(grown(301)).toEqual(['First load, total', 'App scripts']);
});
