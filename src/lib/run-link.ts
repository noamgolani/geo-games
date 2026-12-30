import type { Matcher, Progress } from './engine';
import type { Names } from './names';

export type Unsendable = 'ended' | 'apart';
export type Unreadable =
	'too long' | 'version' | 'alphabet' | 'cut' | 'altered' | 'street' | 'beach' | 'apart';
export type Unjoinable = 'ended' | 'apart';

const start = '#run=1';

const longestLink = 2000;

const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz012345678-9_';

const orders = Array.from({ length: 16 }, (_, order) => order);

const numberBits = (value: number, order: number): string => {
	const binary = (value + 2 ** order).toString(2);
	return '0'.repeat(binary.length - 1 - order) + binary;
};

const listBits = (codes: number[]): string => {
	let last = -1;
	const gaps = codes
		.toSorted((a, b) => a - b)
		.map((code) => {
			const gap = code - last - 1;
			last = code;
			return gap;
		});
	const [shortest = ''] = orders
		.map(
			(order) =>
				order.toString(2).padStart(4, '0') + gaps.map((gap) => numberBits(gap, order)).join('')
		)
		.toSorted((a, b) => a.length - b.length);
	return numberBits(codes.length, 0) + shortest;
};

const packed = ({ named, beaches, hard }: Progress): string => {
	const bits = `${hard ? 1 : 0}${listBits(named)}${listBits(beaches)}0`;
	const letters = bits.match(/.{1,6}/gu) ?? [];
	return (
		start + letters.map((six) => alphabet.charAt(Number.parseInt(six.padEnd(6, '0'), 2))).join('')
	);
};

const listsIn = (bits: string): [number[], number[]] | undefined => {
	let at = 1;
	const next = (order: number): number => {
		const one = bits.indexOf('1', at);
		const end = 2 * one - at + order + 1;
		if (one === -1 || end > bits.length) return Number.NaN;
		at = end;
		return Number.parseInt(bits.slice(one, end), 2) - 2 ** order;
	};
	const list = (): number[] | undefined => {
		const count = next(0);
		const order = Number.parseInt(bits.slice(at, at + 4), 2);
		at += 4;
		if (Number.isNaN(count + order)) return undefined;
		const codes: number[] = [];
		let last = -1;
		while (codes.length < count) {
			last += next(order) + 1;
			if (Number.isNaN(last)) return undefined;
			codes.push(last);
		}
		return codes;
	};
	const named = list();
	const beaches = named && list();
	return beaches && [named, beaches];
};

const piecesIn = (lookup: Matcher, named: number[]): Set<number>[][] => {
	const { touching, network } = lookup.touch();
	const left = new Set(named);
	const networks = new Map<number | undefined, Set<number>[]>();
	for (const first of named) {
		if (!left.delete(first)) continue;
		const piece = new Set([first]);
		for (const code of piece)
			for (const other of touching.get(code) ?? []) if (left.delete(other)) piece.add(other);
		const at = network.get(first);
		const pieces = networks.get(at);
		if (pieces) pieces.push(piece);
		else networks.set(at, [piece]);
	}
	return [...networks.values()];
};

const shareName = ({ full, partial }: Names, pieces: Set<number>[]): boolean =>
	[...new Set([...full.keys(), ...partial.keys()])].some((name) => {
		const codes = [...(full.get(name) ?? []), ...(partial.get(name)?.codes ?? [])];
		return pieces.every((piece) => codes.some((code) => piece.has(code)));
	});

const playable = (lookup: Matcher, { named, hard }: Progress): boolean =>
	!hard ||
	piecesIn(lookup, named).every(
		(pieces) =>
			pieces.length === 1 ||
			shareName(lookup.hebrew, pieces) ||
			shareName(lookup.single().hebrew, pieces) ||
			shareName(lookup.english(), pieces)
	);

export const linkOf = (
	lookup: Matcher,
	run: Progress
): { link: string } | { refused: Unsendable } => {
	if (run.ended) return { refused: 'ended' };
	return playable(lookup, run) ? { link: packed(run) } : { refused: 'apart' };
};

export const runIn = (
	lookup: Matcher,
	link: string
): { run: Progress } | { refused: Unreadable } => {
	if (link.length > longestLink) return { refused: 'too long' };
	if (!link.startsWith(start)) return { refused: 'version' };
	const values = Array.from(link.slice(start.length), (letter) => alphabet.indexOf(letter));
	if (values.includes(-1)) return { refused: 'alphabet' };
	const bits = values.map((value) => value.toString(2).padStart(6, '0')).join('');
	const lists = listsIn(bits);
	if (!lists) return { refused: 'cut' };
	const [named, beaches] = lists;
	const streets = new Set(lookup.streets.map(({ code }) => code));
	if (!named.every((code) => streets.has(code))) return { refused: 'street' };
	const shore = new Set(lookup.beaches.all.map(({ code }) => code));
	if (!beaches.every((code) => shore.has(code))) return { refused: 'beach' };
	const run = { named, beaches, ended: false, hard: bits.startsWith('1') };
	if (packed(run) !== link) return { refused: 'altered' };
	return playable(lookup, run) ? { run } : { refused: 'apart' };
};

export const joined = (
	lookup: Matcher,
	own: Progress,
	linked: Progress
): { run: Progress } | { refused: Unjoinable } => {
	if (own.ended) return { refused: 'ended' };
	const run = {
		...own,
		named: [...new Set([...own.named, ...linked.named])],
		beaches: [...new Set([...own.beaches, ...linked.beaches])]
	};
	return playable(lookup, run) ? { run } : { refused: 'apart' };
};
