import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createServer } from 'vite';

const output = process.argv[2] ?? 'static/preview.png';
const [width, height] = [1200, 630];
const margin = 20;
const city = { scale: 0.54, left: 639, top: 15 };
const goldWidth = 9;
const centre = 538;
const haloWidth = 12;
const lines = [
	['תל אביב', 160, 192],
	['בעל פה', 160, 330],
	['כמה רחובות אתם זוכרים?', 50, 412]
];
const address = [['rehov.app', 38, 474]];
const neighbourhoods = [3, 9, 10, 11, 12, 13, 29, 30, 32, 37, 39, 45];
const longStreets = [
	'נתיבי איילון',
	'נמיר מרדכי',
	'אבן גבירול',
	'רוקח ישראל',
	'בגין מנחם',
	'הירקון',
	'ירושלים',
	'דיזנגוף',
	'יפת',
	'בן יהודה',
	'ההגנה',
	'השלום',
	'לבנון חיים',
	'קבוץ גלויות',
	'ארלוזורוב',
	"ז'בוטינסקי",
	'אלנבי',
	'הרצל',
	'אלון יגאל',
	'שלמה',
	'בן צבי',
	'הטייסים',
	'דבורה הנביאה',
	'ולנברג ראול'
];

const read = (name: string) => JSON.parse(readFileSync(`static/${name}.json`, 'utf8'));
const css = readFileSync('src/lib/tokens.css', 'utf8');
const style = {
	getPropertyValue: (name: string) =>
		new RegExp(`${name}:\\s*([^;]+);`, 'u').exec(css)?.[1]?.trim() ?? ''
};

const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
const load = <Module>(name: string): Promise<Module> =>
	server.ssrLoadModule(`/src/lib/${name}.ts`) as Promise<Module>;
const { sharePicture } = await load<typeof import('../../src/lib/share-picture')>('share-picture');
const { shores, unpackAreas, unpackPlaces } =
	await load<typeof import('../../src/lib/places')>('places');
const { areasOf } = await load<typeof import('../../src/lib/stamps')>('stamps');
const { codesByStreet } = await load<typeof import('../../src/lib/sets')>('sets');
const { unpack } = await load<typeof import('../../src/lib/streets')>('streets');
const { pictureTokens } = await load<typeof import('../../src/lib/tokens')>('tokens');

const tokens = pictureTokens(style);
const file = unpack(read('streets'));
const places = unpackPlaces(read('places'));
const belongs = codesByStreet(read('neighbourhoods'));
const unknown = longStreets.filter((name) => !file.streets.some(({ he }) => he === name));
if (unknown.length > 0) throw new Error(`Not in the street file: ${unknown.join(', ')}`);
const inked = file.streets
	.filter(
		({ he }, index) =>
			longStreets.includes(he) || belongs[index]?.some((code) => neighbourhoods.includes(code))
	)
	.map(({ code }) => code);
const drawing = sharePicture(
	file,
	inked,
	{
		title: '',
		count: '',
		unit: '',
		km: '',
		percent: '',
		address: '',
		dir: 'rtl',
		english: false,
		beaches: { named: 0, total: 0, codes: [] },
		neighbourhoods
	},
	tokens,
	places,
	'',
	areasOf(unpackAreas(read('areas')), shores(places).parks, tokens)
);
await server.close();

const [, hatch = ''] = /<pattern (.*?<\/pattern>)/u.exec(drawing) ?? [];
const [, map = ''] = /<g clip-path="url\(#plate\)">(.*?)<\/g>/u.exec(drawing) ?? [];
const seaOverSand = map
	.replaceAll(
		new RegExp(` fill="(${tokens.sand}|${tokens.awakeSand})"`, 'gu'),
		` fill="$1" stroke="$1" stroke-width="${goldWidth}"`
	)
	.replace(/^((?:<path [^>]*>){2})(.*?)(<path [^>]*stroke-width="1.5")/u, '$2$1$3');
if (!hatch || seaOverSand.startsWith(map.slice(0, 100)))
	throw new Error('The share picture no longer has a hatch and a map to reuse');

const python = (packages: string[], ...command: string[]) =>
	execFileSync('uv', [
		'run',
		'--no-project',
		...packages.flatMap((name) => ['--with', name]),
		'python',
		...command
	]);
const outlined = (text: (string | number)[][], ...fonts: string[]) => {
	const words: { path: string; width: number }[] = JSON.parse(
		python(
			['fonttools==4.69.1', 'brotli==1.2.1', 'uharfbuzz==0.57.0'],
			'tools/preview/outline.py',
			JSON.stringify(text),
			...fonts
		).toString()
	);
	return words.map(
		({ path, width: wide }) => `<path transform="translate(${centre + wide / 2})" d="${path}"/>`
	);
};
const words = [
	...outlined(
		lines,
		'node_modules/@fontsource/frank-ruhl-libre/files/frank-ruhl-libre-hebrew-500-normal.woff2',
		'src/lib/fonts/frank-ruhl-libre-latin-500.woff2'
	),
	...outlined(address, 'src/lib/fonts/rehov-sans-latin-600.woff2')
].join('');

const frame = `x="${margin}" y="${margin}" width="${width - 2 * margin}" height="${height - 2 * margin}"`;
const svg = [
	`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">`,
	`<defs><pattern patternTransform="scale(${1 / city.scale})" ${hatch}<clipPath id="frame"><rect ${frame}/></clipPath></defs>`,
	`<rect width="100%" height="100%" fill="${tokens.paper}"/>`,
	`<g clip-path="url(#frame)"><g transform="translate(${city.left} ${city.top}) scale(${city.scale})">${seaOverSand}</g></g>`,
	`<rect ${frame} fill="none" stroke="${tokens.ink}" stroke-width="2"/>`,
	`<g fill="${tokens.ink}" stroke="${tokens.wash}" stroke-width="${haloWidth}" stroke-linejoin="round" paint-order="stroke">${words}</g>`,
	'</svg>'
].join('');
execFileSync('rsvg-convert', ['--output', output], { input: svg });
python(['pillow==12.0.0'], 'tools/preview/palette.py', output);
