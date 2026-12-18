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

const milliseconds = (style: Declarations, name: string) =>
	Number(read(style, name).replace(/ms$/u, ''));

export const mapTokens = (style: Declarations) => ({
	paper: read(style, 'paper'),
	unnamed: read(style, 'street-unnamed'),
	named: read(style, 'street-named'),
	revealed: read(style, 'street-revealed'),
	casing: read(style, 'street-casing'),
	unnamedWidth: stops(style, 'street-unnamed-width'),
	namedWidth: stops(style, 'street-named-width'),
	revealedWidth: stops(style, 'street-revealed-width'),
	ease: read(style, 'ease'),
	draw: milliseconds(style, 'duration-draw'),
	settle: milliseconds(style, 'duration-settle')
});

export type MapTokens = ReturnType<typeof mapTokens>;
