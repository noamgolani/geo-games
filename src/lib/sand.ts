import type {
	ExpressionSpecification,
	FilterSpecification,
	LayerSpecification,
	LineLayerSpecification
} from 'maplibre-gl';
import { labelFont } from './marks';
import type { PlaceFile } from './places';
import { byZoom, ifState, type MapTokens } from './tokens';

export const sandsIn = (places: PlaceFile | undefined) =>
	(places?.features ?? []).flatMap(({ properties, geometry }) =>
		'code' in properties
			? [{ type: 'Feature' as const, id: properties.code, properties, geometry }]
			: []
	);

export const jointsIn = (places: PlaceFile | undefined) => ({
	type: 'Feature' as const,
	properties: {},
	geometry: { type: 'MultiLineString' as const, coordinates: places?.joints ?? [] }
});

export type Sand = ReturnType<typeof sandsIn>[number];

export const outlines = (sands: Pick<Sand, 'geometry'>[]) =>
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

export const beachLabels = (sands: Sand[], named: Set<number>, english: boolean) =>
	sands
		.filter(({ id }) => named.has(id))
		.map(({ properties, geometry }) => ({
			type: 'Feature' as const,
			properties: { beach: english ? properties.en : properties.he },
			geometry: {
				type: 'Point' as const,
				coordinates: seaSide(
					(geometry.type === 'Polygon' ? geometry.coordinates : geometry.coordinates[0])?.[0] ?? []
				)
			}
		}));

const only = (kind: 'beach' | 'shore'): ExpressionSpecification => ['==', ['get', 'kind'], kind];

const ground = (tokens: MapTokens): ExpressionSpecification => [
	'case',
	only('beach'),
	ifState('awake', tokens.awakeSand, tokens.sand),
	ifState(
		'named',
		ifState('awake', tokens.awakeShoreNamed, tokens.shoreNamed),
		ifState('awake', tokens.awakeShore, tokens.shore)
	)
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
	filter: FilterSpecification,
	color: ExpressionSpecification | string,
	width: ExpressionSpecification,
	opacity: ExpressionSpecification | number
): LineLayerSpecification => ({
	id,
	type: 'line',
	source: 'beach',
	filter,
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
	const land: FilterSpecification = ['has', 'code'];
	const pencil = spreadWith(tokens.beachUnnamedWidth, 2, 1);
	const joint = spreadWith(tokens.beachUnnamedWidth, 1.2, 0.4);
	const ink = spreadWith(tokens.namedWidth, 1, 0.5);
	return [
		outline(tokens, 'beach-pencil', only('beach'), tokens.unnamed, pencil, ifState('named', 0, 1)),
		{
			id: 'beach',
			type: 'fill',
			source: 'beach',
			filter: land,
			paint: { 'fill-color': ground(tokens) }
		},
		outline(tokens, 'beach-spread', land, ground(tokens), byZoom(tokens.beachSpread), 1),
		outline(tokens, 'beach-joint', ['!', land], tokens.paper, joint, 1),
		outline(tokens, 'beach-ink', only('beach'), tokens.named, ink, ifState('named', 1, 0))
	];
};

export const beachLabelLayer = (tokens: MapTokens): LayerSpecification => ({
	id: 'beach-labels',
	type: 'symbol',
	source: 'marks',
	filter: ['has', 'beach'],
	layout: {
		'text-field': ['get', 'beach'],
		'text-font': [labelFont],
		'text-size': ['interpolate', ['linear'], ['zoom'], 12, 12, 15, 15],
		'text-padding': 0,
		'text-variable-anchor': ['right', 'left'],
		'text-radial-offset': 0.6
	},
	paint: {
		'text-color': tokens.named,
		'text-halo-color': tokens.halo,
		'text-halo-width': 2
	}
});
