import { globSync, readFileSync } from 'node:fs';
import { brotliDecompressSync } from 'node:zlib';
import { expect, test } from 'vitest';

const cmapTag = 0;
const nameTag = 5;
const glyfTag = 10;
const locaTag = 11;
const customTag = 63;

const tableOf = (path: string, wanted: number) => {
	const file = readFileSync(path);
	let at = 48;
	const length = () => {
		let value = 0;
		let byte = 0;
		do {
			byte = file.readUInt8(at);
			at += 1;
			value = value * 128 + (byte & 127);
		} while (byte > 127);
		return value;
	};
	let offset = 0;
	let start = 0;
	for (let table = 0; table < file.readUInt16BE(12); table += 1) {
		const flags = file.readUInt8(at);
		const tag = flags & 63;
		at += tag === customTag ? 5 : 1;
		if (tag === wanted) start = offset;
		const plain = length();
		const isOutline = tag === glyfTag || tag === locaTag;
		offset += isOutline === flags < 64 ? length() : plain;
	}
	return brotliDecompressSync(file.subarray(at, at + file.readUInt32BE(20))).subarray(start);
};

const charactersIn = (path: string) => {
	const cmap = tableOf(path, cmapTag);
	const table = cmap.subarray(cmap.readUInt32BE(8));
	expect(table.readUInt16BE(0)).toBe(4);
	const segments = table.readUInt16BE(6) / 2;
	const found = new Set<string>();
	for (let segment = 0; segment < segments - 1; segment += 1) {
		const last = table.readUInt16BE(14 + 2 * segment);
		const first = table.readUInt16BE(16 + 2 * (segments + segment));
		for (let code = first; code <= last; code += 1) found.add(String.fromCodePoint(code));
	}
	return found;
};

const namesIn = (path: string) => {
	const table = tableOf(path, nameTag);
	const texts = table.readUInt16BE(4);
	return new Map(
		Array.from({ length: table.readUInt16BE(2) }, (_, record): [number, string] => {
			const at = 6 + 12 * record;
			const from = texts + table.readUInt16BE(at + 10);
			const text = table.subarray(from, from + table.readUInt16BE(at + 8));
			return [table.readUInt16BE(at + 6), Buffer.from(text).swap16().toString('utf16le')];
		})
	);
};

const typed = [
	...Array.from({ length: 95 }, (_, at) => String.fromCodePoint(32 + at)),
	...'‘’“”–—…'
];

const sources = globSync('src/**/*.{ts,svelte}')
	.filter((path) => !path.endsWith('.spec.ts'))
	.map((path) =>
		readFileSync(path, 'utf8').replaceAll(
			/\\u(?:\{([\dA-F]+)\}|([\dA-F]{4}))/giu,
			(_, long: string | undefined, short: string) =>
				String.fromCodePoint(Number.parseInt(long ?? short, 16))
		)
	);

const data = globSync('static/*.json').map((path) =>
	JSON.stringify(JSON.parse(readFileSync(path, 'utf8')))
);

const needed = new Set(
	[...typed, ...[...sources, ...data].join('')].filter(
		(character) => !/[\p{Cc}\u2066-\u2069\u0590-\u05FF\uFB1D-\uFB4F]/u.test(character)
	)
);

test.each(globSync('src/lib/fonts/*.woff2'))(
	'%s holds every character that the game shows or a player types',
	(path) => {
		const held = charactersIn(path);
		const missing = [...needed].filter((character) => !held.has(character));
		expect(
			missing,
			'add them to `characters` in tools/fonts/subset.ts and run `node tools/fonts/subset.ts`'
		).toEqual([]);
	}
);

test('the map, the share picture and the page all use the cut Latin files', () => {
	expect(globSync('src/lib/fonts/*.woff2')).toHaveLength(3);
	const users = ['src/lib/ink.ts', 'src/lib/share.ts', 'src/lib/tokens.css'];
	for (const path of users)
		expect(readFileSync(path, 'utf8')).not.toMatch(/@fontsource\S+-latin-\d/u);
});

test.each([
	['frank-ruhl-libre', 'frank-ruhl-libre'],
	['rehov-sans', 'ibm-plex-sans-hebrew']
])('the licence of %s lies beside its cut files, unchanged', (family, source) => {
	expect(readFileSync(`src/lib/fonts/${family}-OFL.txt`, 'utf8')).toBe(
		readFileSync(`node_modules/@fontsource/${source}/LICENSE`, 'utf8')
	);
});

test.each([400, 600])(
	'the cut Plex file of weight %s has its own name, because its licence reserves "Plex"',
	(weight) => {
		const {
			0: copyright,
			10: description,
			...names
		} = Object.fromEntries(namesIn(`src/lib/fonts/rehov-sans-latin-${weight}.woff2`));
		expect(copyright).toBe('Copyright 2019 IBM Corp. All rights reserved.');
		expect(description).toBe('A modified subset of IBM Plex Sans Hebrew.');
		expect(names[1]).toContain('Rehov Sans');
		expect(Object.values(names).join(' ')).not.toMatch(/plex/iu);
	}
);
