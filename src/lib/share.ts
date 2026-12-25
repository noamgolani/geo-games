import frankHebrew from '@fontsource/frank-ruhl-libre/files/frank-ruhl-libre-hebrew-500-normal.woff2?url';
import frankLatin from '@fontsource/frank-ruhl-libre/files/frank-ruhl-libre-latin-500-normal.woff2?url';
import plexLatin from '@fontsource/ibm-plex-sans-hebrew/files/ibm-plex-sans-hebrew-latin-600-normal.woff2?url';
import { asset } from '$app/paths';
import type { Landmark, PlaceFile } from './places.ts';
import { type PlateText, sharePicture } from './share-picture.ts';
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

const optional = async <T>(name: 'places.json' | 'landmarks.json'): Promise<T | undefined> => {
	try {
		const response = await fetch(asset(name));
		return response.ok ? await response.json() : undefined;
	} catch {
		return undefined;
	}
};

export const picture = async (file: StreetFile, named: number[], plate: PlateText) => {
	const [fonts, waters, landmarks] = await Promise.all([
		Promise.all([
			face('Frank Ruhl Libre', 500, frankHebrew, hebrew),
			face('Frank Ruhl Libre', 500, frankLatin, latin),
			face('IBM Plex Sans Hebrew', 600, plexLatin, latin)
		]),
		optional<PlaceFile>('places.json'),
		optional<Landmark[]>('landmarks.json')
	]);
	const svg = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
		sharePicture(
			file,
			named,
			plate,
			pictureTokens(getComputedStyle(document.documentElement)),
			{ waters, landmarks },
			fonts.join('')
		)
	)}`;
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
	return { svg, png: new File([blob], 'tel-aviv.png', { type: 'image/png' }) };
};
