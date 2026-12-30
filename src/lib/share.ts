import frankHebrew from '@fontsource/frank-ruhl-libre/files/frank-ruhl-libre-hebrew-500-normal.woff2?url';
import frankLatin from '@fontsource/frank-ruhl-libre/files/frank-ruhl-libre-latin-500-normal.woff2?url';
import plexLatin from '@fontsource/ibm-plex-sans-hebrew/files/ibm-plex-sans-hebrew-latin-600-normal.woff2?url';
import type { Progress } from './engine.ts';
import { en, he } from './later-strings.ts';
import { fetchJson, type PlaceFile, shores } from './places.ts';
import { type AreaFile, type Areas, areasOf } from './stamps.ts';
import { altOf, type PlateText, sharePicture } from './share-picture.ts';
import type { StreetFile } from './streets.ts';
import { pictureTokens } from './tokens.ts';

const hebrew = 'U+0590-05FF, U+FB1D-FB4F';
const latin = 'U+0000-00FF, U+2000-206F';

const inline = async (url: string) => {
	const blob = await (await fetch(url)).blob();
	return new Promise<string>((resolve, reject) => {
		const reader = new FileReader();
		reader.addEventListener('load', () => resolve(String(reader.result)));
		reader.addEventListener('error', () =>
			reject(reader.error ?? new Error(`Could not read ${url}`))
		);
		reader.readAsDataURL(blob);
	});
};

const face = async (family: string, weight: number, url: string, range: string) =>
	`@font-face{font-family:'${family}';font-weight:${weight};src:url(${await inline(url)}) format('woff2');unicode-range:${range}}`;

type Shared = {
	km: number;
	percent: number;
	named: number;
	shore: number;
	neighbourhoods: number[];
	english: boolean;
};

const plateOf = (
	{ beaches, hard }: Progress,
	{ km, percent, named, shore, neighbourhoods, english }: Shared
): PlateText => {
	const words = english ? en : he;
	return {
		title: words.title,
		...words.share_picture(km, percent, named, hard),
		beaches: { named: beaches.length, total: shore, codes: beaches },
		neighbourhoods,
		address: location.host,
		dir: english ? 'ltr' : 'rtl',
		english
	};
};

const messageOf = ({ beaches, hard }: Progress, { km, percent, named, english }: Shared) =>
	(english ? en : he).share_text(km, percent, named, location.origin, hard, beaches.length);

export const picture = async (file: StreetFile, run: Progress, score: Shared) => {
	const plate = plateOf(run, score);
	const [fonts, waters] = await Promise.all([
		Promise.all([
			face('Frank Ruhl Libre', 500, frankHebrew, hebrew),
			face('Frank Ruhl Libre', 500, frankLatin, latin),
			face('IBM Plex Sans Hebrew', 600, plexLatin, latin)
		]),
		fetchJson<PlaceFile>('places.json')
	]);
	const tokens = pictureTokens(getComputedStyle(document.documentElement));
	const areas = plate.neighbourhoods?.length ? await fetchJson<AreaFile>('areas.json') : undefined;
	const draw = (colours?: Areas) =>
		sharePicture(file, run.named, plate, tokens, waters, fonts.join(''), colours);
	const drawn = () => {
		try {
			return draw(areas && areasOf(areas, shores(waters).parks, tokens));
		} catch {
			return draw();
		}
	};
	const svg = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(drawn())}`;
	const image = new Image();
	image.src = svg;
	await image.decode();
	const canvas = document.createElement('canvas');
	canvas.width = image.naturalWidth;
	canvas.height = image.naturalHeight;
	canvas.getContext('2d')?.drawImage(image, 0, 0);
	const blob = await new Promise<Blob | null>((resolve) => {
		canvas.toBlob(resolve, 'image/png');
	});
	if (!blob) throw new Error('The picture could not be drawn');
	return {
		svg,
		png: new File([blob], 'tel-aviv.png', { type: 'image/png' }),
		alt: altOf(plate),
		message: messageOf(run, score)
	};
};
