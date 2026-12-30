import type { ExpressionSpecification } from 'maplibre-gl';

type Declarations = Pick<CSSStyleDeclaration, 'getPropertyValue'>;

const read = (style: Declarations, name: string) => {
	const value = style.getPropertyValue(`--${name}`).trim();
	if (!value) throw new Error(`The design token --${name} is missing from tokens.css`);
	return value;
};

const stops = (style: Declarations, name: string) =>
	read(style, name)
		.split(',')
		.map((stop) => stop.trim().split(/\s+/u).map(Number));

export const milliseconds = (time: string) =>
	time.endsWith('ms') ? Number(time.slice(0, -2)) : Number(time.slice(0, -1)) * 1000;

const awakeTokens = (style: Declarations) => ({
	awake: read(style, 'awake'),
	awakePark: read(style, 'awake-park'),
	awakeSand: read(style, 'awake-sand'),
	shore: read(style, 'shore'),
	awakeShore: read(style, 'awake-shore')
});

export const mapTokens = (style: Declarations) => ({
	paper: read(style, 'land'),
	halo: read(style, 'halo'),
	unnamed: read(style, 'street-unnamed'),
	named: read(style, 'street-named'),
	casing: read(style, 'street-casing'),
	boulevard: read(style, 'boulevard'),
	inkMuted: read(style, 'ink-muted'),
	water: read(style, 'sea-hatch'),
	park: read(style, 'park'),
	sand: read(style, 'sand'),
	...awakeTokens(style),
	here: read(style, 'here'),
	coast: read(style, 'coast'),
	outside: read(style, 'outside'),
	cityEdge: read(style, 'city-edge'),
	unnamedWidth: stops(style, 'street-unnamed-width'),
	namedWidth: stops(style, 'street-named-width'),
	boulevardWidth: stops(style, 'boulevard-width'),
	beachUnnamedWidth: stops(style, 'beach-unnamed-width'),
	beachNamedWidth: stops(style, 'beach-named-width'),
	portNamedWidth: stops(style, 'port-named-width'),
	beachSpread: stops(style, 'beach-spread'),
	maxZoom: Number(read(style, 'zoom-max')),
	ease: read(style, 'ease'),
	fly: milliseconds(read(style, 'duration-fly')),
	draw: milliseconds(read(style, 'duration-draw')),
	settle: milliseconds(read(style, 'duration-settle'))
});

export type MapTokens = ReturnType<typeof mapTokens>;

export const pictureTokens = (style: Declarations) => ({
	paper: read(style, 'paper'),
	unnamed: read(style, 'street-unnamed'),
	named: read(style, 'street-named'),
	ink: read(style, 'ink'),
	muted: read(style, 'ink-muted'),
	water: read(style, 'sea-hatch'),
	wash: read(style, 'sea-wash'),
	park: read(style, 'park'),
	sand: read(style, 'sand'),
	...awakeTokens(style),
	display: read(style, 'font-display'),
	text: read(style, 'font-text')
});

export type PictureTokens = ReturnType<typeof pictureTokens>;

export const ifState = <T extends number | string | ExpressionSpecification>(
	state: 'pen' | 'named' | 'awake',
	on: T,
	off: T
): ExpressionSpecification => ['case', ['boolean', ['feature-state', state], false], on, off];

export const byZoom = (widths: number[][], scale = 1, margin = 0): ExpressionSpecification => [
	'interpolate',
	['exponential', 1.5],
	['zoom'],
	...widths.flatMap(([zoom = 0, width = 0]) => [zoom, width * scale + margin])
];
