export type Street = {
	code: number;
	he: string;
	en: string[];
	type: string;
	km: number;
	lines: [number, number][][];
};

export type StreetFile = {
	totalKm: number;
	streetCount: number;
	streets: Street[];
};
