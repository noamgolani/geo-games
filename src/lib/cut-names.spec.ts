import type { Map as MapLibre } from 'maplibre-gl';
import { expect, test } from 'vitest';
import { hideCutNames } from './cut-names';

type Box = [number, number, number, number];

const container = { clientWidth: 360, clientHeight: 300 };

const screen = () => {
	const names: Record<string, Box> = {};
	const painted: unknown[] = [];
	const resting: (() => void)[] = [];
	const target = {
		on: (_: string, idle: () => void) => resting.push(idle),
		getContainer: () => container,
		queryRenderedFeatures: ([[west, north], [east, south]]: [number, number][]) =>
			Object.entries(names)
				.filter(
					([, [left, top, right, bottom]]) =>
						left <= east && right >= west && top <= south && bottom >= north
				)
				.map(([label]) => ({ properties: { label } })),
		setPaintProperty: (...change: unknown[]) => painted.push(change)
	};
	hideCutNames(Object.assign<MapLibre, typeof target>(Object.create(null), target));
	const rest = () => {
		for (const idle of resting) idle();
	};
	return { names, rest, painted };
};

const hiding = (labels: string) => [
	'mark-labels',
	'text-opacity',
	['case', ['in', ['get', 'label'], labels], 0, 1]
];

test('a landmark name cut by any side of the screen is hidden, and a whole one is not', () => {
	const { names, rest, painted } = screen();
	names['whole'] = [100, 100, 160, 115];
	rest();
	expect(painted).toEqual([]);
	names['top'] = [100, -5, 160, 10];
	names['left'] = [-20, 50, 40, 65];
	names['right'] = [330, 50, 390, 65];
	names['bottom'] = [100, 290, 160, 305];
	rest();
	expect(painted).toEqual([hiding('top,left,right,bottom')]);
});

test('a name comes back once the map has moved, and a map at rest is not painted again', () => {
	const { names, rest, painted } = screen();
	names['clock'] = [330, 50, 390, 65];
	rest();
	rest();
	expect(painted).toHaveLength(1);
	names['clock'] = [200, 50, 260, 65];
	rest();
	rest();
	expect(painted).toEqual([hiding('clock'), hiding('')]);
});

test('no landmark name is part of another, so hiding one never hides a second', async () => {
	const { default: landmarks } = await import('#static/landmarks.json');
	for (const language of ['he', 'en'] as const) {
		const names = landmarks.map((landmark) => landmark[language]);
		for (const name of names) expect(names.filter((other) => other.includes(name))).toEqual([name]);
	}
});
