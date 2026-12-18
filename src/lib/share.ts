import { sharePicture } from './share-picture.ts';
import type { StreetFile } from './streets.ts';
import { pictureTokens } from './tokens.ts';

export const picture = async (file: StreetFile, named: number[], lines: string[], rtl: boolean) => {
	const svg = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
		sharePicture(
			file,
			named,
			lines,
			location.host,
			rtl ? 'rtl' : 'ltr',
			pictureTokens(getComputedStyle(document.documentElement))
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
