export type Street = {
	code: number;
	he: string;
	en: string[];
	type: string;
	km: number;
	lines: [number, number][][];
	unscored?: true;
};

export type StreetFile = {
	totalKm: number;
	streetCount: number;
	bounds: [number, number, number, number];
	streets: Street[];
};
