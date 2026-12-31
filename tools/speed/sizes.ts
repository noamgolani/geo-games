export type BuiltFile = { path: string; text: string; bytes: number };

const total = 'First load, total';
const later = 'Scripts loaded later';
const boards = 'Boards';
const hashNoise = 10;
const dataFile = /\/assets\/(streets|places|areas)\.[\w-]{8}\.json$/u;
const notDownloaded = new Set([
	'_headers',
	'_app/version.json',
	'apple-touch-icon.png',
	'language.js',
	'streets.json',
	'places.json',
	'areas.json',
	'neighbourhoods.json',
	'landmarks.json',
	'trees.json'
]);

const groupOf = ({ path, text }: BuiltFile, page: string) => {
	const data = dataFile.exec(path)?.[1];
	if (data) return `${data}.json`;
	if (path.endsWith('.woff2')) return 'Fonts';
	if (!path.startsWith('_app/') || !path.endsWith('.js')) return 'Page, styles and the rest';
	if (path.includes('/workers/') || text.includes('maplibregl')) return 'Map library and worker';
	if (page.includes(path)) return 'App scripts';
	return text.includes('/api/boards') ? boards : later;
};

export const groupSizes = (files: BuiltFile[]) => {
	const page = files.find(({ path }) => path === 'index.html')?.text ?? '';
	const sizes = new Map([[total, 0]]);
	for (const file of files) {
		if (notDownloaded.has(file.path) || page.includes(`${file.path}" rel="stylesheet" disabled`))
			continue;
		const group = groupOf(file, page);
		sizes.set(group, (sizes.get(group) ?? 0) + file.bytes);
		if (group !== later && group !== boards) sizes.set(total, (sizes.get(total) ?? 0) + file.bytes);
	}
	return sizes;
};

export const checkSizes = (sizes: Map<string, number>, limits: Record<string, number>) =>
	[...new Set([...Object.keys(limits), ...sizes.keys()])].map((group) => {
		const bytes = sizes.get(group) ?? 0;
		const limit = limits[group] ?? 0;
		return { group, bytes, limit, within: bytes > 0 && bytes <= limit };
	});

export const limitsWithBoards = (limits: Record<string, number>, without: Map<string, number>) =>
	Object.fromEntries(
		Object.entries(limits).map(([group, limit]) => [
			group,
			group === later || group === boards
				? limit
				: Math.min(limit, (without.get(group) ?? 0) + hashNoise)
		])
	);
