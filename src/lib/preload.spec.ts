import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import StreetMap from './StreetMap.svelte';

test('the page asks for the places, the landmarks and then the map worker before the map starts', () => {
	const { head } = render(StreetMap, {
		props: {
			file: { totalKm: 0, streetCount: 0, streets: [] },
			named: [],
			beaches: [],
			focus: { streets: [], beaches: [] },
			stamps: [],
			onidle: () => {}
		}
	});
	const preloaded = [...head.matchAll(/<link rel="preload" href="([^"]+)" as="fetch"([^>]*)>/gu)];
	expect(preloaded.map(([, href]) => href)).toEqual([
		expect.stringMatching(/\/places\.json/u),
		expect.stringMatching(/\/landmarks\.json/u),
		expect.stringContaining('maplibre-gl-worker')
	]);
	expect(preloaded.map(([, , rest]) => rest?.includes('crossorigin="anonymous"'))).toEqual([
		false,
		false,
		true
	]);
});
