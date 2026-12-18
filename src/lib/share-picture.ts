import type { StreetFile } from './streets';

const look = {
	width: 1080,
	height: 1350,
	margin: 72,
	mapTop: 280,
	mapBottom: 1200,
	background: '#f4f4f2',
	gray: '#a3a3a0',
	grayWidth: 2,
	lit: '#e8590c',
	litWidth: 5,
	ink: '#1f1f1d',
	muted: '#6b6b68',
	font: "system-ui, -apple-system, 'Segoe UI', Roboto, 'Noto Sans Hebrew', Arial, sans-serif",
	titleSize: 72,
	titleTop: 140,
	lineSize: 44,
	lineGap: 64,
	addressSize: 40,
	addressTop: 1270
};

type Project = (lon: number, lat: number) => [number, number];

const escape = (content: string) =>
	content.replaceAll(/[&<>"']/gu, (character) => `&#${character.codePointAt(0)};`);

const projection = (file: StreetFile): Project => {
	let west = Infinity;
	let east = -Infinity;
	let south = Infinity;
	let north = -Infinity;
	for (const street of file.streets)
		for (const line of street.lines)
			for (const [lon, lat] of line) {
				west = Math.min(west, lon);
				east = Math.max(east, lon);
				south = Math.min(south, lat);
				north = Math.max(north, lat);
			}
	const stretch = Math.cos((((south + north) / 2) * Math.PI) / 180);
	const room = look.width - 2 * look.margin;
	const tall = look.mapBottom - look.mapTop;
	const scale = Math.min(room / ((east - west) * stretch), tall / (north - south));
	const left = (look.width - (east - west) * stretch * scale) / 2;
	const top = look.mapTop + (tall - (north - south) * scale) / 2;
	return (lon, lat) => [
		Math.round(left + (lon - west) * stretch * scale),
		Math.round(top + (north - lat) * scale)
	];
};

const trace = (lines: [number, number][][], project: Project) => {
	let d = '';
	for (const line of lines) {
		let part = '';
		let x = 0;
		let y = 0;
		for (const [lon, lat] of line) {
			const [nextX, nextY] = project(lon, lat);
			if (part === '') part = `M${nextX} ${nextY}l`;
			else if (nextX !== x || nextY !== y) part += `${nextX - x} ${nextY - y} `;
			x = nextX;
			y = nextY;
		}
		if (!part.endsWith('l')) d += part.trimEnd();
	}
	return d;
};

const stroke = (d: string, color: string, width: number) =>
	d === ''
		? ''
		: `<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`;

const label = (content: string, y: number, size: number, color: string, weight: number) =>
	`<text x="${look.width / 2}" y="${y}" font-size="${size}" font-weight="${weight}" fill="${color}" text-anchor="middle">${escape(content)}</text>`;

export const sharePicture = (
	file: StreetFile,
	named: number[],
	lines: string[],
	address: string,
	dir: 'rtl' | 'ltr'
): string => {
	const project = projection(file);
	const lit = new Set(named);
	let gray = '';
	let bright = '';
	for (const street of file.streets)
		if (lit.has(street.code)) bright += trace(street.lines, project);
		else gray += trace(street.lines, project);
	const [title = '', ...rest] = lines;
	return [
		`<svg xmlns="http://www.w3.org/2000/svg" width="${look.width}" height="${look.height}" viewBox="0 0 ${look.width} ${look.height}" font-family="${look.font}">`,
		`<rect width="100%" height="100%" fill="${look.background}"/>`,
		stroke(gray, look.gray, look.grayWidth),
		stroke(bright, look.lit, look.litWidth),
		`<g direction="${dir}" unicode-bidi="embed">`,
		label(title, look.titleTop, look.titleSize, look.ink, 700),
		...rest.map((line, index) =>
			label(line, look.titleTop + look.lineGap * (index + 1.2), look.lineSize, look.muted, 400)
		),
		'</g><g direction="ltr" unicode-bidi="embed">',
		label(address, look.addressTop, look.addressSize, look.ink, 600),
		'</g></svg>'
	].join('');
};
