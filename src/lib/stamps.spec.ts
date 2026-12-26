import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { stampFeatures, stampLayer } from './stamps';
import { mapTokens } from './tokens';

const declared = new Map(
	[
		...readFileSync(new URL('tokens.css', import.meta.url), 'utf8').matchAll(
			/(--[\w-]+):\s*([^;]+);/gu
		)
	].map(([, name, value]) => [name, value])
);
const tokens = mapTokens({ getPropertyValue: (name: string) => declared.get(name) ?? '' });

test('a stamp stands on the label point of its neighbourhood', () => {
	const stamp = { name: 'פלורנטין', total: 60, complete: true };
	expect(stampFeatures([{ ...stamp, label: [34.77, 32.056] }]).features).toEqual([
		{
			type: 'Feature',
			properties: stamp,
			geometry: { type: 'Point', coordinates: [34.77, 32.056] }
		}
	]);
});

test('a half-named neighbourhood is in pencil and only close up, a complete one in ink at every zoom', () => {
	const [half, complete] = [stampLayer(tokens, false), stampLayer(tokens, true)];
	expect(half.paint?.['text-color']).toBe(tokens.inkMuted);
	expect(half.minzoom).toBeGreaterThan(12);
	expect(complete.paint?.['text-color']).toBe(tokens.named);
	expect(complete.minzoom).toBe(0);
	expect(complete.layout).not.toHaveProperty('text-allow-overlap');
	expect(complete.layout?.['symbol-sort-key']).toEqual(['-', ['get', 'total']]);
});
