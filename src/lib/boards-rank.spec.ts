import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { dayText, ranked, titleNames } from './boards-rank.ts';
import { removing } from './boards-removal.ts';
import { removal } from './boards-rules.ts';

const member = (nickname: string, metres: number, own = false) => ({
	nickname,
	own,
	day: '2027-01-02',
	score: [1, metres, 0, 0]
});

const members = [member('Dana', 300), member('Shira', 200, true), member('Yossi', 100)];

beforeEach(() => {
	vi.useFakeTimers({ now: new Date('2027-01-10T12:00:00Z'), toFake: ['Date'] });
});

afterEach(() => {
	vi.useRealTimers();
});

test('the own row shows the score on this device, and takes its place by it', () => {
	const rows = ranked(members, [9, 400, 1, 50]);
	expect(rows.map(({ nickname }) => nickname)).toEqual(['Shira', 'Dana', 'Yossi']);
	expect(rows[0]).toEqual({ ...members[1], score: [9, 400, 1, 50], day: '2027-01-10' });
	expect(ranked(members, [1, 200, 0, 0])).toEqual(members);
});

test.each([
	['2027-01-11', 'היום', 'today'],
	['2027-01-10', 'היום', 'today'],
	['2027-01-09', 'אתמול', 'yesterday'],
	['2027-01-08', '8.1', '8 Jan'],
	['2026-12-28', '28.12', '28 Dec']
])('the day %s reads %s and %s', (day, hebrew, english) => {
	expect([dayText(day, false), dayText(day, true)]).toEqual([hebrew, english]);
});

test('a board is titled with the same two names as in the list, while they are in it', () => {
	const many = [...members, member('Maya', 50)];
	expect(titleNames(many)).toEqual(['Dana', 'Yossi']);
	expect(titleNames(many, ['Maya', 'Dana'])).toEqual(['Maya', 'Dana']);
	expect(titleNames(many, ['Gone', 'Maya'])).toEqual(['Maya', 'Dana']);
	expect(titleNames([member('Shira', 1, true)])).toEqual([]);
});

test('removal is switched off, and when on it asks who, then once more by name', () => {
	expect(removal).toBe(false);
	const ask = vi.fn<Parameters<typeof removing>[0]['ask']>();
	const attempt = vi.fn<Parameters<typeof removing>[0]['attempt']>();
	removing({ english: true, board: 'b', members, ask, attempt }).act();
	const who = ask.mock.calls[0]?.[0];
	expect(who?.choices.map(({ text }) => text)).toEqual(['\u2068Dana\u2069', '\u2068Yossi\u2069']);
	who?.choices[1]?.act();
	const sure = ask.mock.calls[1]?.[0];
	expect(sure?.title).toBe('Remove \u2068Yossi\u2069 from the board?');
	expect(attempt).not.toHaveBeenCalled();
	sure?.choices[0]?.act();
	expect(attempt).toHaveBeenCalledOnce();
});
