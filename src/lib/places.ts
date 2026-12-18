export type Landmark = {
	id: string;
	he: string;
	en: string;
	lon: number;
	lat: number;
	source: string;
	respectful: boolean;
	labelGate: number[];
	near: number[];
};

export type PlaceFile = {
	type: 'FeatureCollection';
	features: {
		type: 'Feature';
		properties: { kind: 'sea' | 'water' };
		geometry:
			| { type: 'Polygon'; coordinates: [number, number][][] }
			| { type: 'MultiPolygon'; coordinates: [number, number][][][] };
	}[];
};
