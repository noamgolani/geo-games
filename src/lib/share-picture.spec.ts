import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import type { Landmark, PlaceFile } from './places';
import sample from './sample-streets.json';
import { type PlateText, sharePicture } from './share-picture';
import type { StreetFile } from './streets';
import type { PictureTokens } from './tokens';

const file = sample as StreetFile;
const codes = file.streets.map((street) => street.code);
const tokens: PictureTokens = {
	paper: '#ebe4d3',
	unnamed: '#87817a',
	named: '#1d1c19',
	ink: '#1d1c19',
	muted: '#5c574d',
	water: '#6f7a80',
	display: "'Frank Ruhl Libre', georgia, serif",
	text: "'IBM Plex Sans Hebrew', system-ui, sans-serif"
};
const hebrew: PlateText = {
	title: 'תל אביב בעל פה',
	count: '12',
	unit: 'רחובות',
	km: '27.8 ק״מ',
	percent: '3.7% מהעיר',
	address: 'geo-games.pages.dev',
	dir: 'rtl',
	english: false
};
const english: PlateText = { ...hebrew, dir: 'ltr', english: true, unit: 'streets' };
const waters: PlaceFile = JSON.parse(
	readFileSync(new URL('../../static/places.json', import.meta.url), 'utf8')
);
const landmarks: Landmark[] = JSON.parse(
	readFileSync(new URL('../../static/landmarks.json', import.meta.url), 'utf8')
);

const strokes = (svg: string) =>
	[...svg.matchAll(/<path d="([^"]*)" fill="none" stroke="([^"]*)" stroke-width="([^"]*)"/gu)].map(
		(match) => ({ width: Number(match[3]), moves: (match[1] ?? '').split('M').length - 1 })
	);

const lineCount = (named: number[]) =>
	file.streets
		.filter((street) => named.includes(street.code))
		.reduce((sum, street) => sum + street.lines.length, 0);

test('named streets are inked at 2.2 px above the 0.45 px pencil', () => {
	const svg = sharePicture(file, [101], hebrew, tokens, {}, '');
	expect(strokes(svg)).toEqual([
		{ width: 0.45, moves: lineCount(codes) - lineCount([101]) },
		{ width: 2.2, moves: lineCount([101]) }
	]);
});

test('an empty progress draws only pencil', () => {
	expect(strokes(sharePicture(file, [], hebrew, tokens, {}, ''))).toEqual([
		{ width: 0.45, moves: lineCount(codes) }
	]);
});

test('the text and the embedded fonts are escaped or passed through as given', () => {
	const svg = sharePicture(
		file,
		[],
		{ ...hebrew, title: '<b>"A" & B</b>', address: 'a.dev/?x=<y>' },
		tokens,
		{},
		'@font-face{font-family:X}'
	);
	expect(svg).toContain('&#60;b&#62;&#34;A&#34;');
	expect(svg).toContain('a.dev/?x=&#60;y&#62;');
	expect(svg).not.toContain('<b>');
	expect(svg).toContain('<style>@font-face{font-family:X}</style>');
});

test('the score column sits at the inline end in Hebrew and the inline start in English', () => {
	expect(sharePicture(file, [], hebrew, tokens, {}, '')).toContain(
		'<text x="1020" y="700" font-size="152"'
	);
	expect(sharePicture(file, [], english, tokens, {}, '')).toContain(
		'<text x="708" y="700" font-size="152"'
	);
});

test('with the place files the plate has a hatched sea, a coastline and thirteen marks', () => {
	const svg = sharePicture(file, [], hebrew, tokens, { waters, landmarks }, '');
	expect(svg).toContain('fill="url(#hatch)"');
	expect(svg.match(/<circle [^>]*r="7"/gu)).toHaveLength(13);
});

test('without the place files the plate is streets on paper', () => {
	const svg = sharePicture(file, [], hebrew, tokens, {}, '');
	expect(svg).not.toContain('fill="url(#hatch)"');
	expect(svg).not.toContain('<circle');
});

const draw = () => sharePicture(file, [102, 104], english, tokens, { waters, landmarks }, '');

test('the same input draws the same picture', () => {
	expect(draw()).toBe(draw());
});
