import { expect, test } from '@playwright/test';
import { areasReady, lookAt, redrawn, settled } from './map';
import { openWith } from './neighbourhoods';
import { mapMatches } from './play';

test.use({ deviceScaleFactor: 3 });

test('named boulevards have tree dots, and the ordinary named streets beside them have none', async ({
	page
}) => {
	await openWith(page, [8, 197, 204, 337, 350, 408, 496]);
	await areasReady(page);
	await lookAt(page, [34.772, 32.067, 34.787, 32.083]);
	await settled(page);
	await expect
		.poll(() =>
			page.locator('.map').evaluate((element) => {
				const { map } = element as HTMLElement & { map: import('maplibre-gl').Map };
				return [
					...new Set(map.queryRenderedFeatures({ layers: ['trees'] }).map(({ id }) => id))
				].toSorted();
			})
		)
		.toEqual([204, 337, 350, 8]);
	const joined = await page.locator('.map').evaluate((element) => {
		const { map } = element as HTMLElement & { map: import('maplibre-gl').Map };
		return map
			.queryRenderedFeatures({ layers: ['casing', 'ink'] })
			.filter(({ properties }) => 'zoom' in properties).length;
	});
	expect(joined).toBe(0);
	await redrawn(page);
	await mapMatches(page, 'boulevards.png', 'device');
});
