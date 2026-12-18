import { expect, test } from 'vitest';
import sample from './sample-streets.json';
import { sharePicture } from './share-picture';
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
	display: "'Frank Ruhl Libre', georgia, serif",
	text: "'IBM Plex Sans Hebrew', system-ui, sans-serif"
};

const strokes = (svg: string) =>
	[...svg.matchAll(/<path d="([^"]*)" fill="none" stroke="([^"]*)"/gu)].map((match) => ({
		color: match[2],
		moves: match[1].split('M').length - 1
	}));

const lineCount = (named: number[]) =>
	file.streets
		.filter((street) => named.includes(street.code))
		.reduce((sum, street) => sum + street.lines.length, 0);

test('named streets are drawn in the lit path above the gray one', () => {
	const svg = sharePicture(file, [101], ['5 km'], 'example.com', 'ltr', tokens);
	const [gray, lit] = strokes(svg);
	expect(lit.moves).toBe(lineCount([101]));
	expect(gray.moves).toBe(lineCount(codes) - lineCount([101]));
	expect(gray.color).not.toBe(lit.color);
});

test('an empty progress draws only the gray path', () => {
	const [gray, ...rest] = strokes(sharePicture(file, [], ['0 km'], 'example.com', 'ltr', tokens));
	expect(gray.moves).toBe(lineCount(codes));
	expect(rest).toEqual([]);
});

test('naming every street leaves no gray path', () => {
	const paths = strokes(sharePicture(file, codes, ['10 km'], 'example.com', 'ltr', tokens));
	expect(paths).toHaveLength(1);
	expect(paths[0].moves).toBe(lineCount(codes));
});

test('the address and text lines are escaped', () => {
	const svg = sharePicture(
		file,
		[],
		['<b>"A" & \'B\'</b>', 'קו שני'],
		'a.dev/?x=<y>',
		'rtl',
		tokens
	);
	expect(svg).toContain('&#60;b&#62;&#34;A&#34; &#38; &#39;B&#39;&#60;/b&#62;');
	expect(svg).toContain('קו שני');
	expect(svg).toContain('a.dev/?x=&#60;y&#62;');
	expect(svg).not.toContain('<b>');
	expect(svg).toContain('direction="rtl"');
});

const draw = () => sharePicture(file, [102, 104], ['4 km', '40%'], 'example.com', 'ltr', tokens);

test('the same input draws the same picture', () => {
	expect(draw()).toBe(draw());
});
