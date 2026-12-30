import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { beachesIn } from './beaches';
import { guess, loadProgress, matcher, newProgress, type Progress } from './engine';
import { joined, linkOf, runIn } from './run-link';
import { type Street, unpack } from './streets';

const read = (name: string) => JSON.parse(readFileSync(`static/${name}`, 'utf8'));
const file = unpack(read('streets.json'));
const shore = beachesIn(read('places.json'));
const lookup = matcher(file, shore);
const streets = file.streets.map(({ code }) => code).toSorted((a, b) => a - b);
const beaches = shore.map(({ code }) => code).toSorted((a, b) => a - b);

const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz012345678-9_';

const run = (named: number[], sand: number[] = [], hard = false): Progress => ({
	named,
	beaches: sand,
	hard
});

const linkFor = (progress: Progress, by = lookup): string => {
	const result = linkOf(by, progress);
	return 'link' in result ? result.link : result.refused;
};

const runsIn = (link: string): Progress[] => {
	const result = runIn(lookup, link);
	return 'run' in result ? [result.run] : [];
};

const inOrder = (progress: Progress): Progress => ({
	...progress,
	named: progress.named.toSorted((a, b) => a - b),
	beaches: progress.beaches.toSorted((a, b) => a - b)
});

const seeded = (seed: number) => {
	let state = seed;
	return (below: number): number => {
		state = (state * 48_271) % 2_147_483_647;
		return state % below;
	};
};

const some = (codes: number[], random: (below: number) => number): number[] => {
	const share = random(101);
	return codes.filter(() => random(100) < share);
};

const wordsIn = (from: string[], count: number, random: (below: number) => number): string[] =>
	Array.from({ length: count }, () => from[random(from.length)] ?? '');

const [lowest = 0] = streets;

const play = (start: Progress, ...texts: string[]) =>
	texts.reduce((progress, text) => guess(lookup, progress, text).progress, start);

const linkFromBits = (bits: string): string =>
	`#run=1${(bits.match(/.{1,6}/gu) ?? [])
		.map((six) => alphabet.charAt(Number.parseInt(six.padEnd(6, '0'), 2)))
		.join('')}`;

test('a run comes back from its link the same, in both modes', () => {
	for (const hard of [false, true])
		for (const [named, sand] of [
			[[], []],
			[[lowest], []],
			[[], [3]],
			[streets, []],
			[streets, beaches]
		] as const) {
			const progress = run([...named], [...sand], hard);
			expect(runIn(lookup, linkFor(progress))).toEqual({ run: progress });
		}
});

test.each([
	['#run=1N9DaHAv_w', false],
	['#run=1t9DaHAv_w', true]
])('the link %s, made when there were 13 beaches, still opens', (link, hard) => {
	const thirteen = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13];
	expect(runIn(lookup, link)).toEqual({ run: run([96, 187], thirteen, hard) });
	const old = matcher(
		file,
		shore.filter(({ code }) => code <= 13)
	);
	expect(runIn(old, linkFor(run([96, 187], [1, 24])))).toEqual({ refused: 'beach' });
});

test('a link names streets in code order and does not repeat the order of play', () => {
	const progress = play(newProgress(), 'דיזנגוף', 'אלנבי', 'חוף גורדון', 'בוגרשוב');
	expect(progress.named.length).toBeGreaterThan(2);
	expect(runIn(lookup, linkFor(progress))).toEqual({ run: inOrder(progress) });
});

test('a link stays short and ends in a letter or a digit', () => {
	const random = seeded(3);
	expect(linkFor(newProgress())).toHaveLength(8);
	expect(linkFor(run(streets, beaches)).length).toBeLessThan(620);
	for (let round = 0; round < 100; round += 1)
		expect(linkFor(run(some(streets, random)))).toMatch(/^#run=1[\w-]{0,700}[A-Za-z0-9]$/u);
});

test('random runs come back from their links the same', () => {
	const random = seeded(1);
	for (let round = 0; round < 100; round += 1) {
		const progress = run(some(streets, random), some(beaches, random));
		expect(runIn(lookup, linkFor(progress))).toEqual({ run: progress });
	}
});

test('every run hard mode lets a player build can be sent and read', () => {
	const random = seeded(2);
	const names = file.streets.flatMap(({ he, en }) => [he, ...he.split(' '), ...en]);
	for (let round = 0; round < 25; round += 1) {
		const progress = play(newProgress(true), ...wordsIn(names, 40, random));
		expect(runIn(lookup, linkFor(progress))).toEqual({ run: inOrder(progress) });
	}
});

test('streets apart that one first guess names together are a hard-mode run', () => {
	for (const text of ['העליה', 'בעלי', 'פרנקל', 'ולפסון', "HA'ALIYA"]) {
		const progress = play(newProgress(true), text);
		expect(progress.named.length).toBeGreaterThan(1);
		expect(runIn(lookup, linkFor(progress))).toEqual({ run: inOrder(progress) });
	}
});

const [dizengoff = 0] = play(newProgress(), 'דיזנגוף').named;
const [sheinkin = 0] = play(newProgress(), 'שינקין').named;

test('a hard-mode run the rule does not allow is neither sent nor read', () => {
	const apart = run([dizengoff, sheinkin], [], true);
	expect(linkOf(lookup, apart)).toEqual({ refused: 'apart' });
	const loose = matcher({ ...file, streets: file.streets.map((one) => ({ ...one, lines: [] })) });
	const link = linkFor(apart, loose);
	expect(link).toMatch(/^#run=1/u);
	expect(runIn(lookup, link)).toEqual({ refused: 'apart' });
	expect(runIn(lookup, linkFor({ ...apart, hard: false }))).toEqual({
		run: inOrder({ ...apart, hard: false })
	});
});

test('a link over the size cap is refused before it is read', () => {
	expect(runIn(lookup, '#run=1'.padEnd(2001, '!'))).toEqual({ refused: 'too long' });
	expect(runIn(lookup, '#run=1'.padEnd(2000, '!'))).toEqual({ refused: 'alphabet' });
});

test('a link of another version, or that is not a run, is refused', () => {
	const link = linkFor(run([dizengoff]));
	for (const other of ['', '#', '#run=', '#stats', link.slice(1), link.replace('=1', '=2')])
		expect(runIn(lookup, other)).toEqual({ refused: 'version' });
});

test('a link with a character outside the alphabet is refused', () => {
	const link = linkFor(run([dizengoff]));
	for (const extra of ['.', ' ', '%20', '=', '<b>', 'א', '😀', '\0', '\n'])
		expect(runIn(lookup, link + extra)).toEqual({ refused: 'alphabet' });
});

test('a link cut anywhere is refused', () => {
	const link = linkFor(run(streets.slice(0, 40), beaches));
	for (let length = 6; length < link.length - 1; length += 1)
		expect(runIn(lookup, link.slice(0, length))).toEqual({ refused: 'cut' });
	expect(runIn(lookup, link.slice(0, -1))).toHaveProperty('refused');
});

test('a link with anything after the run, or packed another way, is refused', () => {
	const link = linkFor(run([dizengoff]));
	for (const extra of ['A', '9', 'AAAA', link.slice(6)])
		expect(runIn(lookup, link + extra)).toEqual({ refused: 'altered' });
	expect(linkFor(newProgress())).toBe(linkFromBits('010000100000'));
	expect(runIn(lookup, linkFromBits('010001100000'))).toEqual({ refused: 'altered' });
	expect(runIn(lookup, linkFromBits('0100001000000'))).toEqual({ refused: 'altered' });
});

const places = (codes: number[]): Street[] =>
	codes.map((code) => ({ code, he: `רחוב ${code}`, en: [], type: '', km: 1, lines: [] }));

const newer = matcher({ ...file, streets: [...places([10_001]), ...file.streets] }, [
	{ code: 99, he: 'חדש', en: 'New', other: [], shore: false },
	...shore
]);

test('a link is refused whole when the map lacks one of its streets or beaches', () => {
	expect(runIn(lookup, linkFor(run([dizengoff, 10_001]), newer))).toEqual({ refused: 'street' });
	expect(runIn(lookup, linkFor(run([dizengoff], [3, 99]), newer))).toEqual({ refused: 'beach' });
});

test('a link still reads after streets are added to the map', () => {
	const progress = run(streets, beaches);
	expect(runIn(newer, linkFor(progress))).toEqual({ run: progress });
});

test('a link cannot ask for endless or huge numbers', () => {
	const huge = `0${'0'.repeat(1100)}${'1'.repeat(1101)}0000${'1'.repeat(6000)}`;
	expect(runIn(lookup, linkFromBits(huge))).toHaveProperty('refused');
	for (const letter of alphabet)
		expect(runIn(lookup, `#run=1${letter.repeat(1994)}`)).toHaveProperty('refused');
});

test('random text never throws, and gives a run only when it is that run’s own link', () => {
	const random = seeded(4);
	const valid = linkFor(run(some(streets, random), beaches));
	const links = Array.from({ length: 2000 }, () => {
		const letters = wordsIn([...alphabet], random(60), random).join('');
		const at = 6 + random(valid.length - 6);
		const changed = valid.slice(0, at) + alphabet.charAt(random(64)) + valid.slice(at + 1);
		return [`#run=1${letters}`, changed];
	}).flat();
	const accepted = links.flatMap((link) => runsIn(link).map((found) => ({ link, found })));
	expect(accepted.length).toBeGreaterThan(0);
	expect(accepted.length).toBeLessThan(2000);
	for (const { link, found } of accepted) {
		expect(linkFor(found)).toBe(link);
		expect(loadProgress(file, JSON.stringify(found), found.hard, shore)).toEqual(found);
	}
});

test('joining keeps the device’s order, adds what the link has more, and changes neither run', () => {
	const own = run([sheinkin, dizengoff], [3]);
	const linked = run([dizengoff, 1], [2, 3]);
	expect(joined(lookup, own, linked)).toEqual({ run: run([sheinkin, dizengoff, 1], [3, 2]) });
	expect(joined(lookup, newProgress(), linked)).toEqual({ run: linked });
	expect(joined(lookup, own, newProgress())).toEqual({ run: own });
	expect(own).toEqual(run([sheinkin, dizengoff], [3]));
	expect(linked).toEqual(run([dizengoff, 1], [2, 3]));
});

test('two hard-mode runs join only into a run the rule allows', () => {
	const own = play(newProgress(true), 'דיזנגוף', 'גורדון');
	expect(joined(lookup, own, run([sheinkin], [], true))).toEqual({ refused: 'apart' });
	const near = play(newProgress(true), 'גורדון');
	expect(joined(lookup, run([dizengoff], [], true), near)).toEqual({
		run: { ...own, named: [dizengoff, ...near.named] }
	});
	const bridge = run(streets, [], true);
	expect(joined(lookup, own, bridge)).toHaveProperty('run');
	const [north = 0, south = 0] = play(newProgress(true), 'העליה').named;
	expect(joined(lookup, run([north], [], true), run([south], [], true))).toEqual({
		run: run([north, south], [], true)
	});
});
