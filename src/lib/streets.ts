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

const damaged = () => new Error('A data file is damaged');

export const numbers = (packed: string) => {
	const found: number[] = [];
	let total = 0;
	let value = 0;
	let scale = 1;
	const codes = bytes(packed);
	for (let at = 0; at < codes.length; at += 1) {
		const code = codes[at] ?? 0;
		const digit = code > 92 ? code - 36 : code - 35;
		value += digit * scale;
		if (digit > 80) scale *= 10;
		else {
			const number = value & 1 ? ~(value >> 1) : value >> 1;
			total += number;
			found.push(number);
			value = 0;
			scale = 1;
		}
	}
	if (total !== 2 * (found.pop() ?? Number.NaN)) throw damaged();
	return found;
};

export const linesOf = (counts: number[], steps: number[], rest = '') => {
	const sixths = bytes(rest);
	let points = 0;
	let drawn = 0;
	for (const count of counts) {
		points += Math.abs(count);
		if (count < 0) drawn -= count;
	}
	if (2 * points !== steps.length || 2 * drawn !== sixths.length) throw damaged();
	let used = 0;
	let fine = 0;
	let lng = 0;
	let lat = 0;
	return counts.map((count) => {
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
	});
};

export const unpack = (packed: PackedStreets): StreetFile => {
	const steps = numbers(packed.steps);
	const [codeSteps, metres, counts, points] = [
		numbers(packed.codes),
		numbers(packed.metres),
		numbers(packed.lines),
		numbers(packed.points)
	];
	const lines = linesOf(points, steps, packed.rest);
	const hebrew = packed.he.split(',');
	const english = packed.en.split(',');
	const lengths = [codeSteps.length, metres.length, counts.length, english.length];
	const total = metres.reduce((sum, length) => sum + length, 0);
	if (
		[packed.streetCount, ...lengths].some((length) => length !== hebrew.length) ||
		total !== Math.round(packed.totalKm * 1000)
	)
		throw damaged();
	let code = 0;
	let read = 0;
	const streets = hebrew.map((names, at) => {
		code += codeSteps[at] ?? 0;
		const from = read;
		read += counts[at] ?? 0;
		const [he = '', ...heAlt] = names.split(';');
		const en = english[at];
		const street: Street = {
			code,
			he,
			en: en ? en.split(';') : [],
			km: (metres[at] ?? 0) / 1000,
			lines: lines.slice(from, read)
		};
		if (heAlt.length > 0) street.heAlt = heAlt;
		return street;
	});
	if (read !== lines.length) throw damaged();
	return { totalKm: packed.totalKm, streetCount: packed.streetCount, streets };
};

export type Focus = {
	streets: number[];
	beaches: number[];
	added?: { streets: number[]; beaches: number[] };
	stamps?: [number, number][];
	quiet?: boolean;
};
