import type { ExpressionSpecification } from 'maplibre-gl';

type Declarations = Pick<CSSStyleDeclaration, 'getPropertyValue'>;

const read = (style: Declarations, name: string) => {
	const value = style.getPropertyValue(`--${name}`).trim();
	if (!value) throw new Error(`The design token --${name} is missing from tokens.css`);
	return value;
};

const byZoom = (style: Declarations, name: string, scale = 1): ExpressionSpecification => [
	'interpolate',
	['exponential', 1.5],
	['zoom'],
	...read(style, name)
		.split(',')
		.flatMap((stop) => {
			const [zoom = 0, width = 0] = stop.trim().split(/\s+/u).map(Number);
			return [zoom, width * scale];
		})
];

export const mapTokens = (style: Declarations) => ({
	paper: read(style, 'paper'),
	unnamed: read(style, 'street-unnamed'),
	named: read(style, 'street-named'),
	unnamedWidth: byZoom(style, 'street-unnamed-width'),
	namedWidth: byZoom(style, 'street-named-width'),
	flashWidth: byZoom(style, 'street-named-width', 1.7)
});

export type MapTokens = ReturnType<typeof mapTokens>;

export const pictureTokens = (style: Declarations) => ({
	paper: read(style, 'paper'),
	unnamed: read(style, 'street-unnamed'),
	named: read(style, 'street-named'),
	ink: read(style, 'ink'),
	muted: read(style, 'ink-muted'),
	display: read(style, 'font-display'),
	text: read(style, 'font-text')
});

export type PictureTokens = ReturnType<typeof pictureTokens>;
