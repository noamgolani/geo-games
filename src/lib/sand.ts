import type {
	ExpressionSpecification,
	LayerSpecification,
	LineLayerSpecification
} from 'maplibre-gl';
import { labelFont } from './marks';
import type { PlaceFile } from './places';
import { byZoom, type MapTokens } from './tokens';

export const sandsIn = (places: PlaceFile | undefined) =>
	(places?.features ?? []).flatMap(({ properties, geometry }) =>
		properties.kind === 'beach'
			? [{ type: 'Feature' as const, id: properties.code, properties, geometry }]
			: []
	);

export type Sand = ReturnType<typeof sandsIn>[number];

export const outlines = (sands: Sand[]) =>
	sands.flatMap(({ geometry }) =>
		geometry.type === 'Polygon' ? geometry.coordinates : geometry.coordinates.flat()
	);

const seaSide = (ring: [number, number][]): [number, number] => {
	const latitudes = ring.map(([, latitude]) => latitude);
	const middle = (Math.min(...latitudes) + Math.max(...latitudes)) / 2;
	const crossings = ring.slice(1).flatMap(([longitude, latitude], index) => {
		const [fromLongitude, fromLatitude] = ring[index] ?? [longitude, latitude];
		return fromLatitude > middle === latitude > middle
			? []
			: [
					fromLongitude +
						((longitude - fromLongitude) * (middle - fromLatitude)) / (latitude - fromLatitude)
				];
	});
	return [Math.min(...crossings), middle];
};

export const beachLabels = (sands: Sand[], named: Set<number>, english: boolean, ended: boolean) =>
	sands
		.filter(({ id }) => ended || named.has(id))
		.map(({ id, properties, geometry }) => ({
			type: 'Feature' as const,
			properties: { beach: english ? properties.en : properties.he, known: named.has(id) },
			geometry: {
				type: 'Point' as const,
				coordinates: seaSide(
					(geometry.type === 'Polygon' ? geometry.coordinates : geometry.coordinates[0])?.[0] ?? []
				)
			}
		}));

const ifNamed = (named: number, unnamed: number): ExpressionSpecification => [
	'case',
	['boolean', ['feature-state', 'named'], false],
	named,
	unnamed
];

const inland = (tokens: MapTokens): ExpressionSpecification => [
	'interpolate',
	['exponential', 1.5],
	['zoom'],
	...tokens.beachSpread.flatMap(([zoom = 0, width = 0]): [number, ExpressionSpecification] => [
		zoom,
		['literal', [width / 2, 0]]
	])
];

const outline = (
	tokens: MapTokens,
	id: string,
	color: string,
	width: ExpressionSpecification,
	opacity: ExpressionSpecification | number
): LineLayerSpecification => ({
	id,
	type: 'line',
	source: 'beach',
	layout: { 'line-cap': 'round', 'line-join': 'round' },
	paint: {
		'line-color': color,
		'line-width': width,
		'line-translate': inland(tokens),
		'line-opacity': opacity
	}
});

export const beachLayers = (tokens: MapTokens): LayerSpecification[] => {
	const spreadWith = (edge: number[][], sides: number, share: number) =>
		byZoom(
			edge.map(([zoom = 0, width = 0], index) => [
				zoom,
				sides * width + share * (tokens.beachSpread[index]?.[1] ?? 0)
			])
		);
	const pencil = spreadWith(tokens.beachUnnamedWidth, 2, 1);
	const missed = spreadWith(tokens.revealedWidth, 2, 1);
	const ink = spreadWith(tokens.namedWidth, 1, 0.5);
	const revealed = outline(tokens, 'beach-revealed', tokens.revealed, missed, ifNamed(0, 1));
	return [
		outline(tokens, 'beach-pencil', tokens.unnamed, pencil, ifNamed(0, 1)),
		{
			...revealed,
			layout: { 'line-cap': 'butt', 'line-join': 'round', visibility: 'none' },
			paint: { ...revealed.paint, 'line-dasharray': [1.5, 1] }
		},
		{ id: 'beach', type: 'fill', source: 'beach', paint: { 'fill-color': tokens.sand } },
		outline(tokens, 'beach-spread', tokens.sand, byZoom(tokens.beachSpread), 1),
		outline(tokens, 'beach-ink', tokens.named, ink, ifNamed(1, 0))
	];
};

export const beachLabelLayer = (tokens: MapTokens): LayerSpecification => ({
	id: 'beach-labels',
	type: 'symbol',
	source: 'marks',
	filter: ['has', 'beach'],
	layout: {
		'text-field': [
			'step',
			['zoom'],
			['case', ['get', 'known'], ['get', 'beach'], ''],
			13,
			['get', 'beach']
		],
		'text-font': [labelFont],
		'text-size': ['interpolate', ['linear'], ['zoom'], 12, 12, 15, 15],
		'text-padding': 0,
		'text-variable-anchor': ['right', 'left'],
		'text-radial-offset': 0.6
	},
	paint: {
		'text-color': ['case', ['get', 'known'], tokens.named, tokens.inkMuted],
		'text-halo-color': tokens.paper,
		'text-halo-width': 2
	}
});
