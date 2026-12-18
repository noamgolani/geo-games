import type { ExpressionSpecification } from 'maplibre-gl';

type Declarations = Pick<CSSStyleDeclaration, 'getPropertyValue'>;

const read = (style: Declarations, name: string) => {
	const value = style.getPropertyValue(`--${name}`).trim();
	if (!value) throw new Error(`The design token --${name} is missing from tokens.css`);
	return value;
};

const byZoom = (style: Declarations, name: string): ExpressionSpecification => [
	'interpolate',
	['exponential', 1.5],
	['zoom'],
	...read(style, name)
		.split(',')
		.flatMap((stop) => stop.trim().split(/\s+/u).map(Number))
];

export const mapTokens = (style: Declarations) => ({
	paper: read(style, 'paper'),
	unnamed: read(style, 'street-unnamed'),
	named: read(style, 'street-named'),
	unnamedWidth: byZoom(style, 'street-unnamed-width'),
	namedWidth: byZoom(style, 'street-named-width')
});
