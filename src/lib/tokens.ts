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

export const mapTokens = (style: Declarations) => ({
	paper: read(style, 'paper'),
	unnamed: read(style, 'street-unnamed'),
	named: read(style, 'street-named'),
	revealed: read(style, 'street-revealed'),
	casing: read(style, 'street-casing'),
	inkMuted: read(style, 'ink-muted'),
	water: read(style, 'water'),
	coast: read(style, 'coast'),
	outside: read(style, 'outside'),
	cityEdge: read(style, 'city-edge'),
	unnamedWidth: stops(style, 'street-unnamed-width'),
	namedWidth: stops(style, 'street-named-width'),
	revealedWidth: stops(style, 'street-revealed-width'),
	revealedOpacity: stops(style, 'street-revealed-opacity'),
	faintOpacity: Number(read(style, 'street-faint-opacity')),
	maxZoom: Number(read(style, 'zoom-max')),
	panMarginKm: Number(read(style, 'pan-margin-km')),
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
	water: read(style, 'water'),
	display: read(style, 'font-display'),
	text: read(style, 'font-text')
});

export type PictureTokens = ReturnType<typeof pictureTokens>;
