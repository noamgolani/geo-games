import areasUrl from '#static/areas.json?url&no-inline';
import landmarksUrl from '#static/landmarks.json?url&no-inline';
import placesUrl from '#static/places.json?url&no-inline';
import streetsUrl from '#static/streets.json?url&no-inline';
import treesUrl from '#static/trees.json?url&no-inline';
import { drawings } from './marks';
import { libraryAtNames } from './worker-case';
import type { AreaFile } from './stamps';
import {
	linesOf,
	type NameFile,
	numbers,
	type NamesFirst,
	readNamesFirst,
	withLines
} from './streets';

export { landmarksUrl, placesUrl };
export { hideCutNames } from './cut-names';
export { addMarkImages } from './marks';
export type { openStamps, Stamp } from './stamps';
export type { treesOn } from './trees';
export { mainMatch } from './main-match';
export { beachLabels, edgesIn, jointsIn, outlines, type Sand, sandsIn } from './sand';

export type Landmark = {
	id: string;
	he: string;
	en: string;
	lon: number;
	lat: number;
	respectful: boolean;
	labelGate: number[];
	near: number[];
	area?: number;
};

export type PlaceFile = {
	type: 'FeatureCollection';
	features: {
		type: 'Feature';
		properties:
			| { kind: 'sea' | 'water' | 'city' | 'park' }
			| { kind: 'beach' | 'shore'; code: number; he: string; en: string };
		geometry:
			| { type: 'Polygon'; coordinates: [number, number][][] }
			| { type: 'MultiPolygon'; coordinates: [number, number][][][] };
	}[];
	joints: [number, number][][];
};

export type PackedPlaces = {
	features: {
		properties: PlaceFile['features'][number]['properties'];
		type: 'Polygon' | 'MultiPolygon';
		points: number[][];
	}[];
	joints: number[];
	steps: string;
};

export const unpackPlaces = ({ features, joints, steps }: PackedPlaces): PlaceFile => {
	const counts = [...features.flatMap(({ points }) => points.flat()), ...joints];
	const lines = linesOf(counts, numbers(steps)).values();
	const line = () => lines.next().value ?? [];
	return {
		type: 'FeatureCollection',
		features: features.map(({ properties, type, points }) => {
			const polygons = points.map((rings) => rings.map(() => line()));
			return {
				type: 'Feature',
				properties,
				geometry:
					type === 'Polygon'
						? { type, coordinates: polygons[0] ?? [] }
						: { type, coordinates: polygons }
			};
		}),
		joints: [...lines]
	};
};

const missing = new Set<string>();

export const recoverOnce = (url: string) => {
	if (missing.has(url)) return;
	if (navigator.onLine) missing.add(url);
	dispatchEvent(new Event('vite:preloadError'));
};

const fetchData = async <Packed, T>(
	url: string,
	open: (packed: Packed) => T,
	read = (response: Response): Promise<Packed> => response.json()
): Promise<T | undefined> => {
	try {
		const response = await fetch(url, { mode: 'no-cors', credentials: 'include' });
		return open(await read(response));
	} catch {
		recoverOnce(url);
		return undefined;
	}
};

export const fetchStreets = (arrived: () => void, named: (names: NameFile) => void) =>
	fetchData(
		streetsUrl,
		({ names, packed }: NamesFirst) => {
			if (!libraryAtNames) arrived();
			return withLines(names, packed);
		},
		(response) => readNamesFirst(response, (names) => [named(names), libraryAtNames && arrived()])
	);

export type PackedAreas = Omit<AreaFile, 'edges'> & { points: number[]; steps: string };

export const unpackAreas = ({ points, steps, ...areas }: PackedAreas): AreaFile => ({
	...areas,
	edges: linesOf(points, numbers(steps))
});

export const fetchAreas = () => fetchData(areasUrl, unpackAreas);

export const unpackTrees = (packed: Record<string, string>): Record<string, number[]> =>
	Object.fromEntries(
		Object.entries(packed).map(([code, steps]) => {
			let gap = 0;
			return [code, numbers(steps).map((step) => (gap += step / 25_000))];
		})
	);

export const fetchTrees = () => fetchData(treesUrl, unpackTrees);

export const fetchPlaces = () => fetchData(placesUrl, unpackPlaces);

export const fetchLandmarks = () => fetchData(landmarksUrl, (landmarks: Landmark[]) => landmarks);

const patience = 4000;

export const inTime = <Data, Library>(file: Promise<Data>, library: Promise<Library>) =>
	Promise.race([
		file,
		library.then(
			() =>
				new Promise<undefined>((giveUp) => {
					setTimeout(giveUp, patience);
				})
		)
	]);

export const firstPlaces = <Library>(library: Promise<Library>) =>
	Promise.all([inTime(fetchPlaces(), library), inTime(fetchLandmarks(), library)]);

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

const mouthGap = 1e-4;

const mouth = (coast: Point[], rivers: Point[][][]) => {
	const bank = ([longitude, latitude]: Point) =>
		rivers.flat(2).find(([lon, lat]) => Math.hypot(lon - longitude, lat - latitude) < mouthGap);
	for (const [index, from] of coast.entries()) {
		const to = coast[index + 1];
		const near = bank(from);
		const far = to && bank(to);
		if (!near || !far) continue;
		const seaward = ([longitude, latitude]: Point, [lon, lat]: Point): Point => [
			2 * longitude - lon,
			2 * latitude - lat
		];
		const gap = [near, seaward(from, near), seaward(to, far), far, near];
		return {
			coast: [coast.slice(0, index + 1), coast.slice(index + 1)],
			rivers: [...rivers, [gap]]
		};
	}
	return { coast: [coast], rivers };
};

export const placeOf = (
	places: PlaceFile | undefined,
	wanted: PlaceFile['features'][number]['properties']['kind']
) => places?.features.find(({ properties: { kind } }) => kind === wanted);

export const shores = (places: PlaceFile | undefined) => {
	const polygons = (kind: 'water' | 'park') => {
		const found = placeOf(places, kind)?.geometry;
		const single = found?.type === 'Polygon' ? [found.coordinates] : [];
		return found?.type === 'MultiPolygon' ? found.coordinates : single;
	};
	const rivers = polygons('water');
	const parks = polygons('park');
	const sea = placeOf(places, 'sea')?.geometry;
	if (sea?.type !== 'Polygon') return { parks, rivers, coast: [], land: undefined };
	const shore = land(coastline(sea.coordinates[0] ?? []));
	return { parks, ...mouth(shore.coast, rivers), land: shore.land };
};

const piece = <Type extends string, Points>(kind: string, type: Type, coordinates: Points) => ({
	type: 'Feature' as const,
	properties: { kind },
	geometry: { type, coordinates }
});

export const ground = (places?: PlaceFile, shore = shores(places)) => {
	const city = placeOf(places, 'city');
	return {
		type: 'FeatureCollection' as const,
		features: [
			piece('land', 'Polygon', (shore.land ?? land([]).land).coordinates),
			piece('park', 'MultiPolygon', shore.parks),
			piece('water', 'MultiPolygon', shore.rivers),
			piece('coast', 'MultiLineString', shore.coast),
			...(city ? [city] : [])
		]
	};
};

const labelIn = (landmark: Landmark, english: boolean) => (english ? landmark.en : landmark.he);

export const marks = (
	landmarks: Landmark[],
	named: Set<number>,
	english: boolean,
	awake: { code: number }[] = []
) =>
	landmarks.map((landmark) => ({
		type: 'Feature' as const,
		properties: {
			known: landmark.respectful || landmark.near.some((code) => named.has(code)),
			label:
				!awake.some(({ code }) => code === landmark.area) &&
				(landmark.labelGate.length === 0 || landmark.labelGate.some((code) => named.has(code)))
					? labelIn(landmark, english)
					: '',
			first: landmark.respectful,
			drawing: !landmark.respectful && Object.hasOwn(drawings, landmark.id) ? landmark.id : 'point'
		},
		geometry: { type: 'Point' as const, coordinates: [landmark.lon, landmark.lat] }
	}));
