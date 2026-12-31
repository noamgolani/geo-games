import { type Box, bounds, kmPerDegree } from './limits';
import { outlines, type Sand } from './sand';
import type { Focus, Street } from './streets';

const nearKm = 1;

const kmApart = (one: Box, other: Box) => {
	const across = Math.max(0, one[0] - other[2], other[0] - one[2]);
	const along = Math.max(0, one[1] - other[3], other[1] - one[3]);
	return Math.hypot(across * Math.cos((one[1] * Math.PI) / 180), along) * kmPerDegree;
};

export const mainMatch = (
	streets: Street[],
	sand: Pick<Sand, 'id' | 'geometry'>[],
	added?: Focus['added']
) => {
	const [main, ...others] = [
		...streets.map(({ code, km, lines }) => ({ isNew: added?.streets.includes(code), km, lines })),
		...sand.map((beach) => ({
			isNew: added?.beaches.includes(beach.id),
			km: 0,
			lines: outlines([beach])
		}))
	].toSorted((a, b) => Number(b.isNew ?? false) - Number(a.isNew ?? false) || b.km - a.km);
	if (!main) return [];
	const middle = bounds(main.lines);
	const reach = Math.max(nearKm, main.km);
	const near = others.filter(({ lines }) => kmApart(middle, bounds(lines)) <= reach);
	return [main, ...near].flatMap(({ lines }) => lines);
};
