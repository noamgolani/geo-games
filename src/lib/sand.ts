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
	properties: { joint: true },
	geometry: { type: 'MultiLineString' as const, coordinates: places?.joints ?? [] }
});

export type Sand = ReturnType<typeof sandsIn>[number];

export const outlines = (sands: Pick<Sand, 'geometry'>[]) =>
	sands.flatMap(({ geometry }) =>
		geometry.type === 'Polygon' ? geometry.coordinates : geometry.coordinates.flat()
	);

export const edgesIn = (places: PlaceFile | undefined) => {
	const ends = new Set(places?.joints.flat().map(String));
	const open = (ring: [number, number][]) => {
		const [first = [], ...rest] = ring.reduce<[number, number][][]>(
			(pieces, point, index) => {
				pieces.at(-1)?.push(point);
				if (ends.has(String(point)) && ends.has(String(ring[index + 1]))) pieces.push([]);
				return pieces;
			},
			[[]]
		);
		const last = rest.pop() ?? first;
		return [[...last, ...first.slice(1)], ...rest].filter((piece) => piece.length > 1);
	};
	return sandsIn(places).map((place) => ({
		type: 'Feature' as const,
		id: place.id,
		properties: { edge: place.properties.kind },
		geometry: {
			type: 'MultiLineString' as const,
			coordinates: outlines([place]).flatMap((ring) => open(ring))
		}
	}));
};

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

const ground = (tokens: MapTokens): ExpressionSpecification => [
	'case',
	['==', ['get', 'kind'], 'beach'],
	ifState('awake', tokens.awakeSand, tokens.sand),
	ifState('awake', tokens.awakeShore, tokens.shore)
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
	layout: { 'line-cap': id === 'beach-joint' ? 'round' : 'butt', 'line-join': 'round' },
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
	const edge: FilterSpecification = ['has', 'edge'];
	const pencil = spreadWith(tokens.beachUnnamedWidth, 2, 1);
	const joint = spreadWith(tokens.beachUnnamedWidth, 1.2, 0.4);
	const ink: ExpressionSpecification = [
		'interpolate',
		['exponential', 1.5],
		['zoom'],
		...tokens.beachNamedWidth.flatMap(([zoom = 0, beach = 0], index) => {
			const [port = 0, spread = 0] = [tokens.portNamedWidth, tokens.beachSpread].map(
				(widths) => widths[index]?.[1]
			);
			const width: ExpressionSpecification = [
				'case',
				['==', ['get', 'edge'], 'beach'],
				2 * beach + spread,
				2 * port + spread
			];
			return [zoom, width];
		})
	];
	return [
		outline(tokens, 'beach-pencil', edge, tokens.unnamed, pencil, ifState('named', 0, 1)),
		outline(tokens, 'beach-ink', edge, tokens.named, ink, ifState('named', 1, 0)),
		{
			id: 'beach',
			type: 'fill',
			source: 'beach',
			filter: land,
			paint: { 'fill-color': ground(tokens) }
		},
		outline(tokens, 'beach-spread', land, ground(tokens), byZoom(tokens.beachSpread), 1),
		outline(tokens, 'beach-joint', ['has', 'joint'], tokens.paper, joint, 1)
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
