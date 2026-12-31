import type { Street } from './streets';

const shrink = 0.8473;

export const treesOn = ({ code, lines }: Street, gaps: Record<string, number[]>) => {
	if (!gaps[code]) return [];
	let seed = code;
	const random = () => (seed = (seed * 48_271) % 65_537) / 65_537;
	const pieces = lines.flatMap((line) =>
		line.slice(1).map((to, index) => [line[index] ?? to, to] as const)
	);
	return [13, 14, 15, 16].flatMap((zoom) => {
		const pixel = 0.59576 / 2 ** zoom;
		const clear = (zoom * 0.8 - 7.2) * pixel;
		const sizes: [number, number][][] = [[], [], []];
		for (const side of [-1, 1]) {
			let start = 0;
			let next = 5 * random() * pixel;
			for (const [[lng, lat], [toLng, toLat]] of pieces) {
				const east = (toLng - lng) * shrink;
				const north = toLat - lat;
				const length = Math.hypot(east, north);
				for (; next < start + length; next += pixel) {
					const at = next;
					if (gaps[side * code]?.some((gap) => Math.abs(gap - at) < clear)) continue;
					const share = (at - start) / length;
					const away = (side * (clear + 1.6 * random() * pixel)) / length;
					sizes[Math.floor(3 * random())]?.push([
						lng + (east * share - north * away) / shrink,
						lat + north * share + east * away
					]);
					next += (5 + 5 * random()) * pixel;
				}
				start += length;
			}
		}
		return sizes.map((coordinates, size) => ({
			type: 'Feature' as const,
			id: code,
			properties: { zoom, radius: (zoom / 3 - 2.6) * (0.8 + size / 5) },
			geometry: { type: 'MultiPoint' as const, coordinates }
		}));
	});
};
