import { readFileSync } from 'node:fs';
import { afterEach, expect, test, vi } from 'vitest';
import { beachesIn } from './beaches';
import { guess, matcher, newProgress, type Progress, union } from './engine';
import { linkOf } from './run-link';
import { arrive, depart, type Question, type Words } from './run-move';
import { unpack } from './streets';

const read = (name: string) => JSON.parse(readFileSync(`static/${name}`, 'utf8'));
const lookup = matcher(unpack(read('streets.json')), beachesIn(read('places.json')));

const play = (hard: boolean, ...texts: string[]) =>
	texts.reduce((progress, text) => guess(lookup, progress, text).progress, newProgress(hard));

const linkFor = (run: Progress) => linkOf(lookup, run) ?? 'refused';

const screen = () => {
	const asked: Question[] = [];
	const said: { line: Words; run?: Progress }[] = [];
	return {
		asked,
		said,
		ask: (question: Question) => {
			asked.push(question);
		},
		say: (line: Words, run?: Progress) => {
			said.push({ line, run });
		},
		close: () => {}
	};
};

const opened = (link: string, normal: Progress, hard = newProgress(true)) => {
	const shown = screen();
	void arrive(lookup, link, (isHard) => (isHard ? hard : normal), shown);
	return shown;
};

const labels = (question?: Question) => question?.choices.map(({ label }) => label.en);

const dizengoff = play(false, 'דיזנגוף');
const allenby = play(false, 'אלנבי', 'חוף גורדון');

afterEach(() => {
	vi.unstubAllGlobals();
});

test('a device with no run in the link’s mode loads it without a question', () => {
	const { asked, said } = opened(linkFor(dizengoff), newProgress(), play(true, 'אלנבי'));
	expect(asked).toEqual([]);
	expect(said).toEqual([{ line: expect.anything(), run: dizengoff }]);
});

test('a device with a run is asked, and each answer does only what it says', () => {
	const { asked, said } = opened(linkFor(allenby), dizengoff);
	expect(said).toEqual([]);
	expect(labels(asked[0])).toEqual(['Combine both games', 'Clear and replace']);
	expect(asked[0]?.choices.map(({ primary }) => primary)).toEqual([true, undefined]);
	expect(asked[0]?.body.en).toBe(
		'Here: 1 street. In the link: 1 street and 1 shore place. Replacing clears the game that is here.'
	);
	expect(asked[0]?.body.he).toBe(
		'כאן: רחוב אחד. בקישור: רחוב אחד ומקום אחד בחוף. החלפה תמחק את המשחק שכאן.'
	);
	asked[0]?.choices.forEach(({ act }) => act());
	expect(said.map(({ run }) => run)).toEqual([
		{ ...dizengoff, named: [...dizengoff.named, ...allenby.named], beaches: allenby.beaches },
		newProgress(),
		allenby
	]);
});

test('a run of beaches only is a run, and is asked about', () => {
	expect(opened(linkFor(dizengoff), play(false, 'חוף גורדון')).asked).toHaveLength(1);
});

test('a link that adds nothing says so and loads nothing', () => {
	for (const own of [dizengoff, play(false, 'דיזנגוף', 'אלנבי')])
		for (const link of [linkFor(dizengoff), linkFor(newProgress())]) {
			const { asked, said } = opened(link, own);
			expect(asked).toEqual([]);
			expect(said).toEqual([
				{
					line: { he: 'המשחק מהקישור כבר נמצא כאן', en: 'The game from the link is already here' },
					run: undefined
				}
			]);
		}
});

test('a hard-mode link looks only at the hard run, and says why it cannot be joined', () => {
	const own = play(true, 'דיזנגוף');
	const { asked } = opened(linkFor(play(true, 'אלנבי')), newProgress(), own);
	expect(asked[0]?.title.en).toContain('hard mode');
	expect(labels(asked[0])).toEqual(['Clear and replace']);
	expect(asked[0]?.body.en).toContain('would not all touch');
	expect(opened(linkFor(play(true, 'אלנבי')), dizengoff).asked).toEqual([]);
});

test('a refused link says one line that holds none of its text, and loads nothing', () => {
	const older = 'This link was made for an older map';
	const damaged = 'This link is damaged or incomplete. Copy it again.';
	for (const [link, line] of [
		['#run=2AAAA', older],
		['#run=', older],
		['#run=1<img src=x onerror=alert(1)>', damaged],
		[linkFor(allenby).slice(0, -2), damaged],
		[`${linkFor(allenby)}AAAA`, damaged],
		['#run=1'.padEnd(5000, 'A'), damaged]
	] as const) {
		const { asked, said } = opened(link, dizengoff);
		expect(asked).toEqual([]);
		expect(said).toEqual([{ line: expect.objectContaining({ en: line }), run: undefined }]);
	}
});

test('a hard-mode run whose streets no longer all touch is not sent, and the view only closes', () => {
	const shown = screen();
	const apart = { ...dizengoff, named: [...dizengoff.named, ...allenby.named], hard: true };
	depart(lookup, apart, shown, 'https://game.test/');
	expect(shown.asked).toHaveLength(1);
	expect(labels(shown.asked[0])).toEqual([]);
	expect(shown.asked[0]?.body.en).toContain('no longer all touch');
});

test('the link is copied whole, never shown, and a refused copy is said', async () => {
	const writeText = vi
		.fn<(text: string) => Promise<void>>()
		.mockResolvedValueOnce()
		.mockRejectedValueOnce(new Error('blocked'));
	vi.stubGlobal('navigator', { clipboard: { writeText } });
	const shown = screen();
	depart(lookup, dizengoff, shown, 'https://game.test/');
	expect(labels(shown.asked[0])).toEqual(['Copy link']);
	shown.asked[0]?.choices[0]?.act();
	await vi.waitFor(() => expect(shown.asked.at(-1)?.body.en).toContain('Link copied'));
	shown.asked[0]?.choices[0]?.act();
	await vi.waitFor(() => expect(shown.asked.at(-1)?.body.en).toContain('blocked'));
	const link = [`https://game.test/${linkFor(dizengoff)}`];
	expect(writeText.mock.calls).toEqual([link, link]);
	expect(JSON.stringify(shown.asked)).not.toContain('#run=');
});

test('a share sheet gets the link, and closing the sheet says nothing', async () => {
	const share = vi
		.fn<(shared: ShareData) => Promise<void>>()
		.mockRejectedValueOnce(new DOMException('', 'AbortError'))
		.mockRejectedValueOnce(new DOMException('', 'NotAllowedError'));
	vi.stubGlobal('navigator', { share });
	const shown = screen();
	depart(lookup, dizengoff, shown, 'https://game.test/');
	expect(labels(shown.asked[0])).toEqual(['Send link', 'Copy link']);
	shown.asked[0]?.choices[0]?.act();
	shown.asked[0]?.choices[0]?.act();
	await vi.waitFor(() => expect(shown.asked).toHaveLength(2));
	expect(shown.asked[1]?.body.en).toContain('blocked');
	expect(share).toHaveBeenCalledWith({ url: `https://game.test/${linkFor(dizengoff)}` });
});

test('streets named after the question was asked are kept by a join and cleared by a replace', () => {
	const shown = screen();
	const here = { run: dizengoff };
	arrive(lookup, linkFor(allenby), () => here.run, shown);
	here.run = play(false, 'דיזנגוף', 'בן יהודה');
	const join = shown.asked[0]?.choices[0];
	const replace = shown.asked[0]?.choices[1];
	expect(shown.said).toEqual([]);
	join?.act();
	expect(shown.said[0]?.run?.named).toEqual([...here.run.named, ...allenby.named]);
	replace?.act();
	expect(shown.said.slice(1).map(({ run }) => run)).toEqual([newProgress(), allenby]);
});

test('a link that adds nothing is already here, also when the hard mode run does not all touch', () => {
	const shown = screen();
	const linked = play(true, 'דיזנגוף');
	const here = union(linked, play(true, 'אלנבי'));
	arrive(lookup, linkFor(linked), () => here, shown);
	expect(shown.asked).toEqual([]);
	expect(shown.said.map(({ line }) => line.en)).toEqual(['The game from the link is already here']);
});

test('a hard-mode join that stopped being possible while the question was open asks again', () => {
	const shown = screen();
	const linked = play(true, 'דיזנגוף');
	const here = { run: play(true, 'בן יהודה') };
	arrive(lookup, linkFor(linked), () => here.run, shown);
	expect(labels(shown.asked[0])).toEqual(['Combine both games', 'Clear and replace']);
	here.run = play(true, 'אלנבי');
	shown.asked[0]?.choices[0]?.act();
	expect(shown.said).toEqual([]);
	expect(labels(shown.asked[1])).toEqual(['Clear and replace']);
});

test('a question shown long after it was asked counts the streets that are here now', () => {
	const shown = screen();
	const here = { run: dizengoff };
	arrive(lookup, linkFor(allenby), () => here.run, shown);
	here.run = play(false, 'דיזנגוף', 'בן יהודה', 'חוף גורדון');
	expect(shown.asked[0]?.body.en).toContain('Here: 3 streets and 1 shore place.');
	expect(shown.asked[0]?.body.he).toContain('כאן: 3 רחובות ומקום אחד בחוף.');
});
