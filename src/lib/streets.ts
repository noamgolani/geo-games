export type NamedStreet = {
	code: number;
	he: string;
	heAlt?: string[];
	en: string[];
	km: number;
};

export type Street = NamedStreet & { lines: [number, number][][] };

export type NameFile = {
	totalKm: number;
	streetCount: number;
	streets: NamedStreet[];
};

export type StreetFile = Omit<NameFile, 'streets'> & { streets: Street[] };

type PackedNames = {
	totalKm: number;
	streetCount: number;
	codes: string;
	he: string;
	en: string;
	metres: string;
};

export type PackedStreets = PackedNames & {
	lines: string;
	points: string;
	steps: string;
	rest: string;
};

const damaged = () => new Error('A data file is damaged');

export const numbers = (packed: string) => {
	const found: number[] = [];
	let total = 0;
	let value = 0;
	let scale = 1;
	const codes = new TextEncoder().encode(packed);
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

export const linesOf = (counts: number[], steps: number[], rest: number[] = []) => {
	let points = 0;
	let drawn = 0;
	for (const count of counts) {
		points += Math.abs(count);
		if (count < 0) drawn -= count;
	}
	if (2 * points !== steps.length || drawn !== rest.length) throw damaged();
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
				const sixths = rest[fine] ?? 0;
				const moreLng = Math.round(sixths / 10);
				line.push([(lng * 10 + moreLng) / 1e6, (lat * 10 + sixths - 10 * moreLng) / 1e6]);
				fine += 1;
			}
		}
		used = end;
		return line;
	});
};

export const unpackNames = (packed: PackedNames): NameFile => {
	const [codeSteps, metres] = [numbers(packed.codes), numbers(packed.metres)];
	const hebrew = packed.he.split(',');
	const english = packed.en.split(',');
	const lengths = [packed.streetCount, codeSteps.length, metres.length, english.length];
	const total = metres.reduce((sum, length) => sum + length, 0);
	if (
		lengths.some((length) => length !== hebrew.length) ||
		total !== Math.round(packed.totalKm * 1000)
	)
		throw damaged();
	let code = 0;
	const streets = hebrew.map((names, at) => {
		code += codeSteps[at] ?? 0;
		const [he = '', ...heAlt] = names.split(';');
		const en = english[at];
		const street: NamedStreet = {
			code,
			he,
			en: en ? en.split(';') : [],
			km: (metres[at] ?? 0) / 1000
		};
		if (heAlt.length > 0) street.heAlt = heAlt;
		return street;
	});
	return { totalKm: packed.totalKm, streetCount: packed.streetCount, streets };
};

export const withLines = (names: NameFile, packed: PackedStreets): StreetFile => {
	const counts = numbers(packed.lines);
	const lines = linesOf(numbers(packed.points), numbers(packed.steps), numbers(packed.rest));
	let read = 0;
	const streets = names.streets.map((street, at) => {
		const from = read;
		read += counts[at] ?? 0;
		return { ...street, lines: lines.slice(from, read) };
	});
	if (counts.length !== streets.length || read !== lines.length) throw damaged();
	return { ...names, streets };
};

export const unpack = (packed: PackedStreets): StreetFile => withLines(unpackNames(packed), packed);

export type NamesFirst = { names: NameFile; packed: PackedStreets };

const afterNames = ',"lines":';

export const readNamesFirst = async (
	response: Response,
	named: (names: NameFile) => void
): Promise<NamesFirst> => {
	let text = '';
	let names: NameFile | undefined;
	const give = (json: string) => {
		const packed: PackedStreets = JSON.parse(json);
		if (!names) named((names = unpackNames(packed)));
		return { names, packed };
	};
	await response.body?.pipeThrough(new TextDecoderStream()).pipeTo(
		new WritableStream({
			write(piece: string) {
				const from = text.length - afterNames.length;
				text += piece;
				const end = names ? -1 : text.indexOf(afterNames, from);
				if (end >= 0) give(`${text.slice(0, end)}}`);
			}
		})
	);
	return give(text);
};

export type Focus = {
	streets: number[];
	beaches: number[];
	added?: { streets: number[]; beaches: number[] };
	stamps?: [number, number][];
	quiet?: boolean;
};
