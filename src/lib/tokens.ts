import type { ExpressionSpecification } from 'maplibre-gl';

type Declarations = Pick<CSSStyleDeclaration, 'getPropertyValue'>;

const reader = (style: Declarations) => (name: string) => {
	const value = style.getPropertyValue(`--${name}`).trim();
	if (!value) throw new Error(`No --${name}`);
	return value;
};

type Read = ReturnType<typeof reader>;

const stops = (widths: string) =>
	widths.split(',').map((stop) => stop.trim().split(/\s+/u).map(Number));

export const milliseconds = (time: string) =>
	time.endsWith('ms') ? Number(time.slice(0, -2)) : Number(time.slice(0, -1)) * 1000;

const awakeTokens = (read: Read) => ({
	awake: read('awake'),
	awakePark: read('awake-park'),
	awakeSand: read('awake-sand'),
	shore: read('shore'),
	awakeShore: read('awake-shore')
});

export const mapTokens = (style: Declarations) => {
	const read = reader(style);
	return {
		paper: read('land'),
		halo: read('halo'),
		unnamed: read('street-unnamed'),
		named: read('street-named'),
		casing: read('street-casing'),
		tree: read('tree'),
		inkMuted: read('ink-muted'),
		water: read('sea-hatch'),
		park: read('park'),
		sand: read('sand'),
		...awakeTokens(read),
		here: read('here'),
		coast: read('coast'),
		outside: read('outside'),
		cityEdge: read('city-edge'),
		unnamedWidth: stops(read('street-unnamed-width')),
		namedWidth: stops(read('street-named-width')),
		beachUnnamedWidth: stops(read('beach-unnamed-width')),
		beachNamedWidth: stops(read('beach-named-width')),
		portNamedWidth: stops(read('port-named-width')),
		beachSpread: stops(read('beach-spread')),
		maxZoom: Number(read('zoom-max')),
		ease: read('ease'),
		fly: milliseconds(read('duration-fly')),
		draw: milliseconds(read('duration-draw')),
		settle: milliseconds(read('duration-settle'))
	};
};

export type MapTokens = ReturnType<typeof mapTokens>;

export const pictureTokens = (style: Declarations) => {
	const read = reader(style);
	return {
		paper: read('paper'),
		unnamed: read('street-unnamed'),
		named: read('street-named'),
		ink: read('ink'),
		muted: read('ink-muted'),
		water: read('sea-hatch'),
		wash: read('sea-wash'),
		park: read('park'),
		sand: read('sand'),
		...awakeTokens(read),
		display: read('font-display'),
		text: read('font-text')
	};
};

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
