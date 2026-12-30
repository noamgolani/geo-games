import type { Areas } from './stamps';
import { type PlaceFile, shores } from './places';
import { edgesIn, outlines, sandsIn } from './sand';
import type { Street, StreetFile } from './streets';
import { en, he } from './later-strings.ts';
import type { PictureTokens } from './tokens';

const mapBottom = 1082;
const mapPadding = 36;
const closestMap = 3;
const mapFill = 0.8;
const pencilWidth = 0.6;
const oneStreetInk = 9;
const tenfoldInk = 2;
const coastWidth = 1.5;
const jointWidth = 5;
const hatchGap = 10;
const hatchLine = 1.5;

const look = {
	width: 1080,
	height: 1350,
	frame: 28,
	score: { inset: 60, count: { size: 144, y: 1214 }, unit: { size: 38, y: 1278 } },
	scoreAboveNeighbourhoods: {
		count: { size: 144, y: 1200 },
		unit: { size: 38, y: 1254 },
		neighbourhoods: { size: 26, y: 1296 }
	},
	caption: {
		inset: 468,
		title: { size: 48, y: 1152 },
		row: { size: 36, y: 1221 },
		address: { size: 26, y: 1278 },
		rules: [1176, 1242]
	}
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
	beaches?: { named: number; total: number; codes: number[] };
	neighbourhoods?: number[];
};

type Point = [number, number];
type Project = (point: Point) => Point;

const escape = (content: string) =>
	content.replaceAll(/[&<>"']/gu, (character) => `&#${character.codePointAt(0)};`);

const range = (values: number[]) =>
	values.reduce<[number, number]>(
		([low, high], value) => [Math.min(low, value), Math.max(high, value)],
		[Infinity, -Infinity]
	);

const middle = (low: number, high: number) => (low + high) / 2;

const extent = (streets: Street[], stretch: number) => {
	const points = streets.flatMap((street) => street.lines.flat());
	const [west, east] = range(points.map(([lon]) => lon * stretch));
	const [south, north] = range(points.map(([, lat]) => lat));
	return {
		x: middle(west, east),
		y: middle(south, north),
		width: east - west,
		height: north - south
	};
};

const projection = (city: Street[], named: Street[]): Project => {
	const stretch = Math.cos((extent(city, 1).y * Math.PI) / 180);
	const width = look.width - 2 * (look.frame + mapPadding);
	const height = mapBottom - look.frame - 2 * mapPadding;
	const fit = (box: { width: number; height: number }) =>
		Math.min(width / box.width, height / box.height);
	const whole = extent(city, stretch);
	const aim = named.length > 0 ? extent(named, stretch) : whole;
	const furthest = fit(whole);
	const scale = Math.max(furthest, Math.min(closestMap * furthest, mapFill * fit(aim)));
	const towards = (from: number, to: number, side: number) => {
		const reach = (side / furthest - side / scale) / 2;
		return from + Math.min(reach, Math.max(-reach, to - from));
	};
	const x = towards(whole.x, aim.x, width);
	const y = towards(whole.y, aim.y, height);
	return ([lon, lat]) => [
		Math.round((look.width / 2 + (lon * stretch - x) * scale) * 10) / 10,
		Math.round((middle(look.frame, mapBottom) + (y - lat) * scale) * 10) / 10
	];
};

const trace = (lines: Point[][], project: Project) =>
	lines
		.filter((line) => line.length > 1)
		.map((line) => `M${line.map((point) => project(point).join(' ')).join('L')}`)
		.join('');

const stroke = (d: string, color: string, width: number, cap = 'round') =>
	d === ''
		? ''
		: `<path d="${d}" fill="none" stroke="${escape(color)}" stroke-width="${width}" stroke-linecap="${cap}" stroke-linejoin="round"/>`;

const text = (
	content: string,
	inset: number,
	{ size, y }: { size: number; y: number },
	plate: PlateText,
	font: string
) =>
	`<text x="${plate.dir === 'rtl' ? look.width - inset : inset}" y="${y}" font-size="${size}" font-family="${escape(font)}">${escape(content)}</text>`;

const sand = (
	waters: PlaceFile | undefined,
	project: Project,
	tokens: PictureTokens,
	codes: number[],
	ink: number,
	awake: number[]
) => {
	const sands = sandsIn(waters);
	const inked = edgesIn(waters).filter(({ id }) => codes.includes(id));
	const fill = (kind: 'beach' | 'shore', isAwake: boolean, color: string) => {
		const some = sands.filter(
			({ id, properties }) => properties.kind === kind && awake.includes(id) === isAwake
		);
		return some.length > 0
			? `<path d="${trace(outlines(some), project)}" fill="${escape(color)}"/>`
			: '';
	};
	return [
		stroke(
			trace(
				inked.flatMap(({ geometry }) => geometry.coordinates),
				project
			),
			tokens.named,
			ink,
			'butt'
		),
		fill('beach', false, tokens.sand),
		fill('beach', true, tokens.awakeSand),
		fill('shore', false, tokens.shore),
		fill('shore', true, tokens.awakeShore),
		stroke(trace(waters?.joints ?? [], project), tokens.paper, jointWidth)
	].join('');
};

const sea = (
	waters: PlaceFile | undefined,
	project: Project,
	tokens: PictureTokens,
	{ beaches, neighbourhoods = [] }: PlateText,
	ink: number,
	areas: Areas | undefined
) => {
	const shore = shores(waters);
	const [, hole = []] = shore.land?.coordinates ?? [];
	const open = `<path d="${trace([hole], project)}Z"`;
	return [
		hole.length > 0 ? `${open} fill="${escape(tokens.wash)}"/>${open} fill="url(#hatch)"/>` : '',
		`<path d="${trace(shore.parks.flat(), project)}" fill="${escape(tokens.park)}" fill-rule="evenodd"/>`,
		...(areas?.features ?? [])
			.filter(({ id }) => neighbourhoods.includes(id))
			.map(
				({ properties, geometry }) =>
					`<path d="${trace(geometry.coordinates.flat(), project)}" fill="${escape(properties.color)}" fill-rule="evenodd"/>`
			),
		`<path d="${trace(shore.rivers.flat(), project)}" fill="${escape(tokens.water)}"/>`,
		beaches && (beaches.named > 0 || neighbourhoods.length > 0)
			? sand(
					waters,
					project,
					tokens,
					beaches.codes,
					ink,
					(areas?.beaches ?? [])
						.filter(([, area]) => neighbourhoods.includes(area))
						.map(([beach]) => beach)
				)
			: '',
		stroke(trace(shore.coast, project), tokens.ink, coastWidth)
	].join('');
};

const beachCount = ({ beaches, english }: PlateText) =>
	beaches?.named ? (english ? en : he).share_beaches(beaches.named, beaches.total) : '';

const neighbourhoodCount = ({ neighbourhoods, english }: PlateText) =>
	neighbourhoods?.length ? (english ? en : he).share_neighbourhoods(neighbourhoods.length) : '';

export const altOf = (plate: PlateText) =>
	[
		`${plate.count} ${plate.unit}`,
		plate.km,
		plate.percent,
		neighbourhoodCount(plate),
		beachCount(plate)
	]
		.filter(Boolean)
		.join(' · ');

const beachLine = (plate: PlateText, tokens: PictureTokens) => {
	const count = beachCount(plate);
	if (!count) return '';
	const { english, dir } = plate;
	const { size, y } = look.caption.address;
	const x = english ? look.width - look.score.inset : look.score.inset;
	return `<text direction="${dir}" text-anchor="end" x="${x}" y="${y}" font-size="${size}" font-family="${escape(tokens.display)}" font-weight="500" fill="${escape(tokens.ink)}">${count}</text>`;
};

const caption = (plate: PlateText, tokens: PictureTokens) => {
	const { score, scoreAboveNeighbourhoods, caption: column } = look;
	const { count, unit } = plate.neighbourhoods?.length ? scoreAboveNeighbourhoods : score;
	const [from, to] =
		plate.dir === 'rtl'
			? [score.inset, look.width - column.inset]
			: [column.inset, look.width - score.inset];
	return [
		`<g direction="${plate.dir}" text-anchor="start" fill="${escape(tokens.ink)}" font-weight="500">`,
		text(plate.count, score.inset, count, plate, tokens.display),
		text(plate.unit, score.inset, unit, plate, tokens.display),
		plate.neighbourhoods?.length
			? text(
					neighbourhoodCount(plate),
					score.inset,
					scoreAboveNeighbourhoods.neighbourhoods,
					plate,
					tokens.display
				)
			: '',
		text(plate.title, column.inset, column.title, plate, tokens.display),
		text(`${plate.km} · ${plate.percent}`, column.inset, column.row, plate, tokens.display),
		'</g>',
		...column.rules.map(
			(y) => `<path d="M${from} ${y + 0.5}H${to}" stroke="${escape(tokens.ink)}" stroke-width="1"/>`
		),
		`<g direction="ltr" text-anchor="${plate.dir === 'rtl' ? 'end' : 'start'}" fill="${escape(tokens.ink)}" font-weight="600">`,
		text(plate.address, column.inset, column.address, plate, tokens.text),
		'</g>',
		beachLine(plate, tokens)
	].join('');
};

const inkWidth = (streets: number) =>
	Math.round((oneStreetInk - tenfoldInk * Math.log10(Math.max(1, streets))) * 10) / 10;

export const sharePicture = (
	file: StreetFile,
	named: number[],
	plate: PlateText,
	tokens: PictureTokens,
	waters: PlaceFile | undefined,
	fonts: string,
	areas?: Areas
): string => {
	const lit = new Set(named);
	const pencil = file.streets.filter((street) => !lit.has(street.code));
	const ink = file.streets.filter((street) => lit.has(street.code));
	const project = projection(file.streets, ink);
	const { frame, width, height } = look;
	return [
		`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
		`<defs><style>${fonts}</style>`,
		`<pattern id="hatch" width="${width}" height="${hatchGap}" patternUnits="userSpaceOnUse"><rect width="${width}" height="${hatchLine}" fill="${escape(tokens.water)}"/></pattern>`,
		`<clipPath id="plate"><rect x="${frame}" y="${frame}" width="${width - 2 * frame}" height="${mapBottom - frame}"/></clipPath></defs>`,
		`<rect width="100%" height="100%" fill="${escape(tokens.paper)}"/>`,
		`<g clip-path="url(#plate)">`,
		sea(waters, project, tokens, plate, inkWidth(ink.length), areas),
		stroke(
			trace(
				pencil.flatMap((street) => street.lines),
				project
			),
			tokens.unnamed,
			pencilWidth
		),
		stroke(
			trace(
				ink.flatMap((street) => street.lines),
				project
			),
			tokens.named,
			inkWidth(ink.length)
		),
		'</g>',
		`<rect x="${frame + 0.5}" y="${frame + 0.5}" width="${width - 2 * frame - 1}" height="${height - 2 * frame - 1}" fill="none" stroke="${escape(tokens.ink)}" stroke-width="1"/>`,
		`<path d="M${frame} ${mapBottom + 0.5}H${width - frame}" stroke="${escape(tokens.ink)}" stroke-width="1"/>`,
		caption(plate, tokens),
		'</svg>'
	].join('');
};
