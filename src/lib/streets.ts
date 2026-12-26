export type Street = {
	code: number;
	he: string;
	heAlt?: string[];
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

export type Focus = { streets: number[]; beaches: number[]; stamps?: [number, number][] };
