export type Answer = { status: number; type: string };

const hashed = String.raw`[\w./-]+\/_app\/immutable\/[\w./-]+`;
const script = new RegExp(`import\\("(${hashed}\\.js)"\\)`, 'gu');
const stylesheet = new RegExp(`<link href="(${hashed}\\.css)" rel="stylesheet">`, 'gu');

const paths = (html: string, pattern: RegExp) =>
	[...html.matchAll(pattern)].flatMap(([, path]) => path ?? []);

export const filesOf = (html: string) => {
	const scripts = paths(html, script);
	const styles = paths(html, stylesheet);
	return {
		scripts,
		styles,
		styled: styles.length > 0 || html.includes('<style>'),
		version: scripts.find((path) => path.includes('/entry/app.'))
	};
};

export const shown = (header: string | null) =>
	JSON.stringify(header?.replaceAll(/[#[]/gu, '') ?? 'none');

export const answerFault = ({ status, type }: Answer, wanted: string) =>
	status === 200 && type.includes(wanted)
		? undefined
		: `answered ${status} ${shown(type)}, not 200 ${wanted}`;

export const brokenAtEnd = (polls: string[][], last = 5) =>
	polls.length < last || polls.slice(-last).every((faults) => faults.length > 0);

export const namedIn = (html: string) =>
	(html.match(/_app\/immutable\/[\w./-]+/gu) ?? []).join(' ');

const commitIn = (marker: string | undefined) =>
	/^\{"version":"([\da-f]{40})"\}$/u.exec(marker ?? '')?.[1];

export const placeOf = (markers: string[], here: string[], main: string[]) => {
	const commit = commitIn(markers[0]);
	if (!commit || markers.some((marker) => marker !== markers[0])) return { place: 'unknown' };
	if (here.includes(commit)) return { commit, place: 'here' };
	return main.includes(commit) ? { commit, place: 'newer' } : { place: 'unknown' };
};

export const settles = async (
	round: () => Promise<string[]>,
	wanted: number,
	until: number,
	clean = 0
): Promise<boolean> => {
	if (clean === wanted) return true;
	if (Date.now() > until) return false;
	const faults = await round();
	return settles(round, wanted, until, faults.length > 0 ? 0 : clean + 1);
};
