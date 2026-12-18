import { coastline, land, type Landmark, marks, type PlaceFile } from './places';
import type { StreetFile } from './streets';
import type { PictureTokens } from './tokens';

const look = {
	width: 1080,
	height: 1350,
	frame: 28,
	map: { left: 36, right: 908, top: 52, bottom: 1298 },
	column: { start: 708, end: 1020 },
	pencil: 0.45,
	ink: 2.2,
	coast: 2,
	water: 1.6,
	hatch: { gap: 10, line: 1.5 },
	mark: { ring: 7, stroke: 2, dot: 2.6 },
	title: { size: 52, first: 108, second: 164 },
	count: { size: 152, baseline: 700 },
	unit: { size: 40, baseline: 752 },
	rows: { size: 40, rules: [782, 856], baselines: [828, 902] },
	address: { size: 26, baseline: 1282 }
};

export type PlateText = {
	title: string;
	count: string;
	unit: string;
	km: string;
	percent: string;
	address: string;
	dir: 'rtl' | 'ltr';
	english: boolean;
};

export type Places = { waters?: PlaceFile; landmarks?: Landmark[] };

type Point = [number, number];
type Project = (point: Point) => Point;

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
	const { left, right, top, bottom } = look.map;
	const stretch = Math.cos((((south + north) / 2) * Math.PI) / 180);
	const scale = Math.min(
		(right - left) / ((east - west) * stretch),
		(bottom - top) / (north - south)
	);
	const start = right - (east - west) * stretch * scale;
	const high = top + (bottom - top - (north - south) * scale) / 2;
	return ([lon, lat]) => [
		Math.round((start + (lon - west) * stretch * scale) * 10) / 10,
		Math.round((high + (north - lat) * scale) * 10) / 10
	];
};

const trace = (lines: Point[][], project: Project) =>
	lines
		.filter((line) => line.length > 1)
		.map((line) => `M${line.map((point) => project(point).join(' ')).join('L')}`)
		.join('');

const stroke = (d: string, color: string, width: number) =>
	d === ''
		? ''
		: `<path d="${d}" fill="none" stroke="${escape(color)}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`;

const text = (content: string, y: number, size: number, plate: PlateText, font: string) =>
	`<text x="${plate.dir === 'rtl' ? look.column.end : look.column.start}" y="${y}" font-size="${size}" font-family="${escape(font)}">${escape(content)}</text>`;

const sea = (waters: PlaceFile | undefined, project: Project, tokens: PictureTokens) => {
	const open = waters?.features.find((feature) => feature.properties.kind === 'sea');
	const water = waters?.features.find((feature) => feature.properties.kind === 'water');
	const rivers =
		water?.geometry.type === 'MultiPolygon'
			? water.geometry.coordinates.flat()
			: (water?.geometry.coordinates ?? []);
	if (open?.geometry.type !== 'Polygon')
		return stroke(trace(rivers, project), tokens.water, look.water);
	const shore = land(coastline(open.geometry.coordinates[0] ?? []));
	const [, hole = []] = shore.land.coordinates;
	return [
		`<path d="${trace([hole], project)}Z" fill="url(#hatch)"/>`,
		stroke(trace(rivers, project), tokens.water, look.water),
		stroke(trace([shore.coast], project), tokens.ink, look.coast)
	].join('');
};

const points = (landmarks: Landmark[], named: number[], project: Project, tokens: PictureTokens) =>
	marks(landmarks, new Set(named), false)
		.map((mark) => {
			const [lon = 0, lat = 0] = mark.geometry.coordinates;
			const [x, y] = project([lon, lat]);
			const color = escape(mark.properties.known ? tokens.ink : tokens.unnamed);
			return `<circle cx="${x}" cy="${y}" r="${look.mark.ring}" fill="${escape(tokens.paper)}" stroke="${color}" stroke-width="${look.mark.stroke}"/><circle cx="${x}" cy="${y}" r="${look.mark.dot}" fill="${color}"/>`;
		})
		.join('');

const column = (plate: PlateText, tokens: PictureTokens) => {
	const [first = '', ...rest] = plate.title.split(' ');
	const firstLine = [first, rest.shift() ?? ''].join(' ').trim();
	const rule = (y: number) =>
		`<path d="M${look.column.start} ${y + 0.5}H${look.column.end}" stroke="${escape(tokens.ink)}" stroke-width="1"/>`;
	return [
		`<g direction="${plate.dir}" text-anchor="start" fill="${escape(tokens.ink)}" font-weight="500">`,
		text(firstLine, look.title.first, look.title.size, plate, tokens.display),
		text(rest.join(' '), look.title.second, look.title.size, plate, tokens.display),
		text(plate.count, look.count.baseline, look.count.size, plate, tokens.display),
		text(plate.unit, look.unit.baseline, look.unit.size, plate, tokens.display),
		text(plate.km, look.rows.baselines[0] ?? 0, look.rows.size, plate, tokens.display),
		text(plate.percent, look.rows.baselines[1] ?? 0, look.rows.size, plate, tokens.display),
		'</g>',
		...look.rows.rules.map((y) => rule(y)),
		`<g direction="ltr" text-anchor="${plate.dir === 'rtl' ? 'end' : 'start'}" fill="${escape(tokens.ink)}" font-weight="600">`,
		text(plate.address, look.address.baseline, look.address.size, plate, tokens.text),
		'</g>'
	].join('');
};

export const sharePicture = (
	file: StreetFile,
	named: number[],
	plate: PlateText,
	tokens: PictureTokens,
	places: Places,
	fonts: string
): string => {
	const project = projection(file);
	const lit = new Set(named);
	const pencil = file.streets.filter((street) => !lit.has(street.code));
	const ink = file.streets.filter((street) => lit.has(street.code));
	const { frame, width, height, hatch } = look;
	return [
		`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
		`<defs><style>${fonts}</style>`,
		`<pattern id="hatch" width="${width}" height="${hatch.gap}" patternUnits="userSpaceOnUse"><rect width="${width}" height="${hatch.line}" fill="${escape(tokens.water)}" fill-opacity="0.45"/></pattern>`,
		`<clipPath id="plate"><rect x="${frame}" y="${frame}" width="${width - 2 * frame}" height="${height - 2 * frame}"/></clipPath></defs>`,
		`<rect width="100%" height="100%" fill="${escape(tokens.paper)}"/>`,
		`<g clip-path="url(#plate)">`,
		sea(places.waters, project, tokens),
		stroke(
			trace(
				pencil.flatMap((street) => street.lines),
				project
			),
			tokens.unnamed,
			look.pencil
		),
		stroke(
			trace(
				ink.flatMap((street) => street.lines),
				project
			),
			tokens.named,
			look.ink
		),
		points(places.landmarks ?? [], named, project, tokens),
		'</g>',
		`<rect x="${frame + 0.5}" y="${frame + 0.5}" width="${width - 2 * frame - 1}" height="${height - 2 * frame - 1}" fill="none" stroke="${escape(tokens.ink)}" stroke-width="1"/>`,
		column(plate, tokens),
		'</svg>'
	].join('');
};
