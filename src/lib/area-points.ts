import type { Neighbourhood } from './reached.svelte.ts';
import type { AreaFile } from './stamps.ts';

export { gardens as allGardens } from './gardens.ts';

export const areaPoints = (
	file?: AreaFile | null,
	set?: Pick<Neighbourhood, 'code' | 'label'>
): [number, number][] => {
	const points = file?.areas.flatMap((rings, at) => {
		const code = file.codes[at];
		const wanted = set ? set.code === code : file.beaches.some(([, area]) => area === code);
		return wanted ? rings.flat().flatMap((edge) => file.edges[Math.max(edge, ~edge)] ?? []) : [];
	});
	return points ?? (set ? [set.label] : []);
};
