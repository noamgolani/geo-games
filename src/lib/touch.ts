import type { StreetFile } from './streets';

export type Touch = { touching: Map<number, Set<number>>; network: Map<number, number> };

const touchingIn = (file: StreetFile): Touch['touching'] => {
	const touching: Touch['touching'] = new Map();
	const meeting = new Map<number, number[]>();
	for (const { code, lines } of file.streets) {
		const others = new Set<number>();
		touching.set(code, others);
		for (const [lon, lat] of lines.flat()) {
			const place = Math.round(lon * 1e5) * 1e8 + Math.round(lat * 1e5);
			const here = meeting.get(place);
			if (!here) meeting.set(place, [code]);
			else if (!here.includes(code)) {
				for (const other of here) {
					others.add(other);
					touching.get(other)?.add(code);
				}
				here.push(code);
			}
		}
	}
	return touching;
};

export const touchOf = (file: StreetFile): Touch => {
	const touching = touchingIn(file);
	const network: Touch['network'] = new Map();
	for (const first of touching.keys()) {
		if (network.has(first)) continue;
		const joined = new Set([first]);
		for (const code of joined) {
			network.set(code, first);
			for (const other of touching.get(code) ?? []) joined.add(other);
		}
	}
	return { touching, network };
};

const grownBy = (touching: Touch['touching'], lit: Set<number>, waiting: number[]): number[] => {
	const near = waiting.filter((code) =>
		[...(touching.get(code) ?? [])].some((other) => lit.has(other))
	);
	if (near.length === 0) return [];
	const rest = waiting.filter((code) => !near.includes(code));
	return [...near, ...grownBy(touching, new Set([...lit, ...near]), rest)];
};

export const reachable = (
	{ touching, network }: Touch,
	named: number[],
	wanted: number[]
): number[] => {
	const begun = new Set(named.map((code) => network.get(code)));
	const free = wanted.filter((code) => !begun.has(network.get(code)));
	const rest = wanted.filter((code) => !free.includes(code));
	return [...free, ...grownBy(touching, new Set([...named, ...free]), rest)];
};
