import { expect, test } from 'vitest';
import { beaconTokens } from './visits.ts';

test('only the live addresses count visits, never a preview or a local copy', () => {
	expect([...beaconTokens.keys()]).toEqual(['rehov.app', 'geo-games.pages.dev']);
});
