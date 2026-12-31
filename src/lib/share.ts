import frankHebrew from '@fontsource/frank-ruhl-libre/files/frank-ruhl-libre-hebrew-500-normal.woff2?url';
import frankLatin from './fonts/frank-ruhl-libre-latin-500.woff2?url';
import rehovLatin from './fonts/rehov-sans-latin-600.woff2?url';
import type { Progress } from './engine.ts';
import { en, he } from './Dialogs.svelte';
import { fetchAreas, fetchPlaces, inTime, shores } from './places.ts';
import { areasOf } from './awake.ts';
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
		reader.addEventListener('error', () => reject(reader.error));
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

export const picture = async (
	file: StreetFile,
	{ named: codes, beaches, hard }: Progress,
	{ km, percent, named, shore, neighbourhoods, english }: Shared
) => {
	const words = english ? en : he;
	const plate: PlateText = {
		title: words.title,
		...words.share_picture(km, percent, named, hard),
		beaches: { total: shore, codes: beaches },
		neighbourhoods,
		address: location.host,
		dir: english ? 'ltr' : 'rtl',
		english
	};
	const faces = Promise.all([
		face('Frank Ruhl Libre', 500, frankLatin, latin),
		face('Frank Ruhl Libre', 500, frankHebrew, hebrew),
		face('Rehov Sans', 600, rehovLatin, latin)
	]);
	const [fonts, waters, areas] = await Promise.all([
		faces,
		inTime(fetchPlaces(), faces),
		neighbourhoods.length > 0 ? inTime(fetchAreas(), faces) : undefined
	]);
	const tokens = pictureTokens(getComputedStyle(document.documentElement));
	const draw = (colours?: ReturnType<typeof areasOf>) =>
		sharePicture(file, codes, plate, tokens, waters, fonts.join(''), colours);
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
	const canvas = new OffscreenCanvas(image.naturalWidth, image.naturalHeight);
	canvas.getContext('2d')?.drawImage(image, 0, 0);
	const blob = await canvas.convertToBlob();
	return {
		svg,
		png: new File([blob], 'tel-aviv.png', { type: 'image/png' }),
		alt: altOf(plate),
		message: words.share_text(km, percent, named, location.origin, hard, beaches.length)
	};
};
