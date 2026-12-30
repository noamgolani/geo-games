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

export type Got = { body: Buffer; fault?: string };

const link = /(?<=["'`(])\.{0,2}\/[\w./-]+\.(?:js|css|json|woff2)(?=["'`)])/gu;

export const linksIn = (text: string, from: string) =>
	[...text.matchAll(link)]
		.map(([path]) => new URL(path, new URL(from, 'https://site.test')).pathname)
		.filter((path) => path.startsWith('/_app/immutable/'));

export const gather = async (
	get: (path: string) => Promise<Got>,
	asked: string[],
	files = new Map<string, Buffer>()
): Promise<Map<string, Buffer>> => {
	const wanted = [...new Set(asked)].filter((path) => !files.has(path));
	if (wanted.length === 0) return files;
	const links = await Promise.all(
		wanted.map(async (path) => {
			const { body, fault } = await get(path);
			if (fault) throw new Error(fault);
			files.set(path, body);
			return /\.(?:js|css)$/u.test(path) ? linksIn(body.toString(), path) : [];
		})
	);
	return gather(get, links.flat(), files);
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
