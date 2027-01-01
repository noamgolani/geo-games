import { expect, test } from 'vitest';
import { beaconTokens, missCounter } from './visits.ts';

test('only the live addresses count visits, never a preview or a local copy', () => {
	expect([...beaconTokens.keys()]).toEqual(['rehov.app', 'geo-games.pages.dev']);
});

const player = (hostname = 'rehov.app', signals = {}, ...on: [boolean?]) => {
	const sent: string[] = [];
	const page = Object.assign(new EventTarget(), {
		visibilityState: 'visible' as DocumentVisibilityState
	});
	const turn = (state: DocumentVisibilityState) => {
		page.visibilityState = state;
		page.dispatchEvent(new Event('visibilitychange'));
	};
	const send = (body: string) => {
		sent.push(body);
	};
	const count = missCounter(page, hostname, signals, send, ...on);
	const miss = (typed: string, language: string, mode: string) => count?.(typed, language, mode);
	return { counts: count !== undefined, sent, miss, turn };
};

test('the switch is off: no counter exists, so nothing is sent and the note has no extra line', () => {
	const { counts, sent, miss, turn } = player();
	miss('Rothchild', 'en', 'normal');
	turn('hidden');
	expect(counts).toBe(false);
	expect(sent).toEqual([]);
});

test('with the switch on, failed guesses count on rehov.app only', () => {
	expect(player('rehov.app', { doNotTrack: null }, true).counts).toBe(true);
	for (const host of ['www.rehov.app', 'geo-games.pages.dev', 'x.geo-games.pages.dev', 'localhost'])
		expect(player(host, {}, true).counts).toBe(false);
});

test('Do Not Track and Global Privacy Control each stop the counting', () => {
	for (const signals of [{ doNotTrack: '1' }, { globalPrivacyControl: true }]) {
		const { counts, sent, miss, turn } = player('rehov.app', signals, true);
		miss('Rothchild', 'en', 'normal');
		turn('hidden');
		expect(counts).toBe(false);
		expect(sent).toEqual([]);
	}
});

test('nothing leaves until the page is hidden, and then only the text, language and mode', () => {
	const { sent, miss, turn } = player('rehov.app', {}, true);
	miss('Rothchild!', 'en', 'normal');
	miss('ירקון', 'he', 'hard');
	turn('visible');
	expect(sent).toEqual([]);
	turn('hidden');
	expect(sent).toEqual(['en\tnormal\trothchild\nhe\thard\tירקון']);
	turn('hidden');
	expect(sent).toHaveLength(1);
});

test('a text is sent once in a visit, and a filtered one never', () => {
	const { sent, miss, turn } = player('rehov.app', {}, true);
	miss('Rothchild', 'en', 'normal');
	miss('rothchild', 'he', 'hard');
	miss('dana@example.com', 'en', 'normal');
	miss('052-123-4567', 'en', 'normal');
	turn('hidden');
	miss('ROTHCHILD', 'en', 'normal');
	turn('hidden');
	expect(sent).toEqual(['en\tnormal\trothchild']);
});

test('at most 3 requests of 10 texts leave at once', () => {
	const { sent, miss, turn } = player('rehov.app', {}, true);
	for (let index = 100; index < 150; index += 1) miss(`street ${index}`, 'en', 'normal');
	turn('hidden');
	expect(sent.map((body) => body.split('\n').length)).toEqual([10, 10, 10]);
});
