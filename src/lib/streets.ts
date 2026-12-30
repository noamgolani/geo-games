export type Street = {
	code: number;
	he: string;
	heAlt?: string[];
	en: string[];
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
	codes: string;
	he: string;
	en: string;
	metres: string;
	lines: string;
	points: string;
	steps: string;
	rest: string;
};

const bytes = (text: string) => new TextEncoder().encode(text);

const numbers = (packed: string) => {
	const found: number[] = [];
	let value = 0;
	let scale = 1;
	const codes = bytes(packed);
	for (let at = 0; at < codes.length; at += 1) {
		const code = codes[at] ?? 0;
		const digit = code > 92 ? code - 36 : code - 35;
		value += digit * scale;
		if (digit > 80) scale *= 10;
		else {
			found.push(value & 1 ? ~(value >> 1) : value >> 1);
			value = 0;
			scale = 1;
		}
	}
	return found;
};

export const lineReader = (packed: string, rest = '') => {
	const steps = numbers(packed);
	const sixths = bytes(rest);
	let used = 0;
	let fine = 0;
	let lng = 0;
	let lat = 0;
	return (count: number) => {
		const line: [number, number][] = [];
		const end = used + 2 * Math.abs(count);
		let east = 0;
		let north = 0;
		for (let at = used; at < end; at += 2) {
			east += steps[at] ?? 0;
			north += steps[at + 1] ?? 0;
			lng += east;
			lat += north;
			if (at === used) {
				east = 0;
				north = 0;
			}
			if (count > 0) line.push([lng / 1e5, lat / 1e5]);
			else {
				line.push([
					(lng * 10 + (sixths[fine] ?? 0) - 53) / 1e6,
					(lat * 10 + (sixths[fine + 1] ?? 0) - 53) / 1e6
				]);
				fine += 2;
			}
		}
		used = end;
		return line;
	};
};

export const unpack = (packed: PackedStreets): StreetFile => {
	const lineOf = lineReader(packed.steps, packed.rest);
	const [steps, metres, lines, points] = [
		numbers(packed.codes),
		numbers(packed.metres),
		numbers(packed.lines),
		numbers(packed.points)
	];
	const english = packed.en.split(',');
	let code = 0;
	let read = 0;
	const streets = packed.he.split(',').map((names, at) => {
		code += steps[at] ?? 0;
		const from = read;
		read += lines[at] ?? 0;
		const [he = '', ...heAlt] = names.split(';');
		const en = english[at];
		const street: Street = {
			code,
			he,
			en: en ? en.split(';') : [],
			km: (metres[at] ?? 0) / 1000,
			lines: points.slice(from, read).map((count) => lineOf(count))
		};
		if (heAlt.length > 0) street.heAlt = heAlt;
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
