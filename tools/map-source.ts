import { existsSync, readFileSync, realpathSync } from 'node:fs';

const named = [
	'index.ts',
	'source/worker.ts',
	'util/evented.ts',
	'source/vector_tile_worker_source.ts',
	'data/feature_index.ts'
];

const stop = (what: string, todo: string) =>
	new Error(`${what}\n${todo}\nRead "Size limits and coverage floor" in docs/contributing.md.`);

export const checkMapSource = (source: string) => {
	const moved = named.filter((file) => !existsSync(`${source}/${file}`));
	if (moved.length > 0)
		throw stop(
			`MapLibre changed: its source no longer has ${moved.join(', ')}.`,
			'Find where that code went and change the names in tools/map-source.ts and vite.config.ts.'
		);
	if (realpathSync(source) !== source)
		throw stop(
			`MapLibre is reached through a link: ${source} is really ${realpathSync(source)}.`,
			'The build needs a real node_modules folder: run npm ci in this folder.'
		);
};

export const mapLicence = (source: string) => {
	const file = readFileSync(`${source}/../dist/maplibre-gl-worker.mjs`, 'utf8');
	const [notice = ''] = /^\/\*.*?\*\//su.exec(file) ?? [];
	if (!notice.includes('@license'))
		throw stop(
			'MapLibre changed: dist/maplibre-gl-worker.mjs no longer starts with its licence notice.',
			'The site must ship that notice: find it and change mapLicence in tools/map-source.ts.'
		);
	return notice;
};

export const withoutDecoder = (code: string) => {
	const smaller = code
		.replace(/import \{MLTVectorTile\}.*/u, '')
		.replace(/new MLTVectorTile\([\w.]+\)(\.layers)?/u, 'undefined');
	if (smaller === code || smaller.includes('MLTVectorTile'))
		throw stop(
			'MapLibre changed: its tile decoder, MLTVectorTile, is not used the way it was.',
			'Read how this file uses it now and change withoutDecoder in tools/map-source.ts.'
		);
	return smaller;
};

export const checkMapFiles = (files: string[]) => {
	const found = files.filter((file) => file.includes('/workers/'));
	if (found.length !== 2)
		throw stop(
			`MapLibre's worker and the code it shares must be two files, but the build made ${found.length}: ${found.join(', ') || 'none'}.`,
			'MapLibre or the bundler now divides the code another way: change mapPart in vite.config.ts.'
		);
};
