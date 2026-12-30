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

export type PackedStreets = {
	totalKm: number;
	streetCount: number;
	codeSteps: number[];
	he: string[];
	heAlt: { [code: string]: string[] };
	en: string[][];
	type: string[];
	km: number[];
	steps: number[][][];
};

const packedUnits = 1e6;

export const lineReader = (units: number) => {
	let lng = 0;
	let lat = 0;
	return (steps: number[]) => {
		const line: [number, number][] = [];
		for (let at = 0; at < steps.length; at += 2) {
			lng += steps[at] ?? 0;
			lat += steps[at + 1] ?? 0;
			line.push([lng / units, lat / units]);
		}
		return line;
	};
};

export const unpack = (packed: PackedStreets): StreetFile => {
	let code = 0;
	const lineOf = lineReader(packedUnits);
	const streets = packed.codeSteps.map((step, at) => {
		code += step;
		const street: Street = {
			code,
			he: packed.he[at] ?? '',
			en: packed.en[at] ?? [],
			type: packed.type[at] ?? '',
			km: packed.km[at] ?? 0,
			lines: (packed.steps[at] ?? []).map((steps) => lineOf(steps))
		};
		const heAlt = packed.heAlt[code];
		if (heAlt) street.heAlt = heAlt;
		return street;
	});
	return { totalKm: packed.totalKm, streetCount: packed.streetCount, streets };
};

export type Focus = {
	streets: number[];
	beaches: number[];
	added?: { streets: number[]; beaches: number[] };
	stamps?: [number, number][];
	quiet?: boolean;
};
