import { drawings } from './marks';

export { addMarkImages } from './marks';

export type Landmark = {
	id: string;
	he: string;
	en: string;
	lon: number;
	lat: number;
	respectful: boolean;
	labelGate: number[];
	near: number[];
};

export type PlaceFile = {
	type: 'FeatureCollection';
	features: {
		type: 'Feature';
		properties: { kind: 'sea' | 'water' | 'city' };
		geometry:
			| { type: 'Polygon'; coordinates: [number, number][][] }
			| { type: 'MultiPolygon'; coordinates: [number, number][][][] };
	}[];
};

type Point = [number, number];

const edge = 1e-6;

export const coastline = (sea: Point[]) => {
	const longitudes = sea.map(([longitude]) => longitude);
	const latitudes = sea.map(([, latitude]) => latitude);
	const west = Math.min(...longitudes);
	const south = Math.min(...latitudes);
	const north = Math.max(...latitudes);
	const onClipBox = ([longitude, latitude]: Point) =>
		longitude <= west + edge || latitude <= south + edge || latitude >= north - edge;
	const open = sea.slice(0, -1);
	const start = Math.max(
		0,
		open.findIndex((point) => onClipBox(point))
	);
	return [...open.slice(start), ...open.slice(0, start)].filter((point) => !onClipBox(point));
};

const world: Point[] = [
	[-180, -85],
	[180, -85],
	[180, 85],
	[-180, 85],
	[-180, -85]
];

const reach = 0.2;

const beyond = ([fromLongitude, fromLatitude]: Point, [longitude, latitude]: Point): Point => {
	const length = Math.hypot(longitude - fromLongitude, latitude - fromLatitude) || 1;
	return [
		longitude + ((longitude - fromLongitude) / length) * reach,
		latitude + ((latitude - fromLatitude) / length) * reach
	];
};

const area = (ring: Point[]) =>
	ring
		.slice(1)
		.reduce(
			(sum, [longitude, latitude], index) =>
				sum + ((ring[index]?.[0] ?? 0) - longitude) * ((ring[index]?.[1] ?? 0) + latitude),
			0
		);

export const land = (coast: Point[]) => {
	const first = coast.at(0);
	const last = coast.at(-1);
	if (!first || !last || coast.length < 2)
		return { coast, land: { type: 'Polygon' as const, coordinates: [world] } };
	const step = Math.max(1, Math.floor(coast.length / 20));
	const head = beyond(coast[step] ?? last, first);
	const tail = beyond(coast.at(-1 - step) ?? first, last);
	const shore = [head, ...coast, tail];
	const sea: Point[] = [...shore, [-180, tail[1]], [-180, head[1]], head];
	const hole = Math.sign(area(sea)) === Math.sign(area(world)) ? sea.toReversed() : sea;
	return { coast: shore, land: { type: 'Polygon' as const, coordinates: [world, hole] } };
};

const crowding = 0.002;

const labelIn = (landmark: Landmark, english: boolean) => (english ? landmark.en : landmark.he);

export const marks = (landmarks: Landmark[], named: Set<number>, english: boolean, ended = false) =>
	landmarks.map((landmark, index) => ({
		type: 'Feature' as const,
		properties: {
			known: landmark.respectful || landmark.near.some((code) => named.has(code)),
			label:
				ended ||
				landmark.labelGate.length === 0 ||
				landmark.labelGate.some((code) => named.has(code))
					? labelIn(landmark, english)
					: '',
			first: landmark.respectful,
			crowded: landmarks
				.slice(0, index)
				.some(
					({ lon, lat }) =>
						Math.abs(lon - landmark.lon) < crowding && Math.abs(lat - landmark.lat) < crowding
				),
			drawing: !landmark.respectful && Object.hasOwn(drawings, landmark.id) ? landmark.id : 'point'
		},
		geometry: { type: 'Point' as const, coordinates: [landmark.lon, landmark.lat] }
	}));
