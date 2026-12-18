import { expect, test } from 'vitest';
import { countsVisit } from './visits.ts';

test('only the live site with a token counts a visit', () => {
	expect(countsVisit('geo-games.pages.dev', 'token')).toBe(true);
	expect(countsVisit('noa-22-credit-analytics.geo-games.pages.dev', 'token')).toBe(false);
	expect(countsVisit('1a2b3c4d.geo-games.pages.dev', 'token')).toBe(false);
	expect(countsVisit('localhost', 'token')).toBe(false);
	expect(countsVisit('geo-games.pages.dev', '')).toBe(false);
});
