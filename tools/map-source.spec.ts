import {
	cpSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	realpathSync,
	renameSync,
	rmSync,
	symlinkSync,
	writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, expect, test } from 'vitest';
import {
	checkMapFiles,
	checkMapSource,
	mapLicence,
	mapNotices,
	withoutDecoder
} from './map-source.ts';

const installed = realpathSync(`${import.meta.dirname}/../node_modules/maplibre-gl`);
const folder = realpathSync(mkdtempSync(join(tmpdir(), 'map-source-')));
const copy = join(folder, 'maplibre-gl');
const decoderUsers = ['source/vector_tile_worker_source.ts', 'data/feature_index.ts'];

cpSync(`${installed}/src`, `${copy}/src`, { recursive: true });
cpSync(`${installed}/dist/maplibre-gl-worker.mjs`, `${copy}/dist/maplibre-gl-worker.mjs`);

afterAll(() => rmSync(folder, { recursive: true }));

test('the installed MapLibre has every part the build names', () => {
	expect(() => checkMapSource(`${installed}/src`)).not.toThrow();
	expect(mapLicence(`${installed}/src`)).toMatch(
		/3-Clause BSD[^]*\* Other packages inside: \/map-licences\.txt\n\*\/$/u
	);
});

test.each(decoderUsers)('the tile decoder is taken out of %s', (file) => {
	const code = readFileSync(`${installed}/src/${file}`, 'utf8');
	expect(code).toContain('MLTVectorTile');
	expect(withoutDecoder(code)).not.toContain('MLTVectorTile');
	expect(() => withoutDecoder(code.replaceAll('MLTVectorTile', 'Renamed'))).toThrow(
		'its tile decoder, MLTVectorTile, is not used the way it was'
	);
});

test('a source file that moved is named', () => {
	const [from, to] = [`${copy}/src/source/worker.ts`, `${copy}/src/source/moved.ts`];
	renameSync(from, to);
	expect(() => checkMapSource(`${copy}/src`)).toThrow('no longer has source/worker.ts');
	renameSync(to, from);
	expect(() => checkMapSource(`${copy}/src`)).not.toThrow();
});

test('a linked node_modules folder is named as the cause', () => {
	symlinkSync(copy, join(folder, 'linked'));
	expect(() => checkMapSource(join(folder, 'linked/src'))).toThrow(
		'The build needs a real node_modules folder'
	);
});

test('a published worker without its licence notice stops the build', () => {
	const worker = `${copy}/dist/maplibre-gl-worker.mjs`;
	const code = readFileSync(worker, 'utf8');
	writeFileSync(worker, code.slice(code.indexOf('*/') + 2));
	expect(() => mapLicence(`${copy}/src`)).toThrow('no longer starts with its licence notice');
	writeFileSync(worker, `/* another note */${code}`);
	expect(() => mapLicence(`${copy}/src`)).toThrow('no longer starts with its licence notice');
});

test('the notices hold the licence text of each package once, and no local path', () => {
	const packages = realpathSync(`${installed}/..`);
	const notices = mapNotices([
		`${packages}/murmurhash-js/murmurhash3_gc.js`,
		`${packages}/murmurhash-js/index.js`,
		`${packages}/@mapbox/unitbezier/index.js`,
		`${packages}/@maplibre/maplibre-gl-style-spec/dist/node_modules/quickselect/index.mjs`,
		'/game/src/lib/map.ts',
		'\0vite/preload-helper.js'
	]);
	expect(notices.match(/^\S+ [\d.]+ \(.+\)$/gmu)).toStrictEqual([
		'@mapbox/unitbezier 1.0.0 (BSD-2-Clause)',
		'murmurhash-js 1.0.0 (MIT)',
		'quickselect 3.0.0 (ISC)'
	]);
	expect(notices).toContain('Copyright (C) 2008 Apple Inc.');
	expect(notices).toContain('Copyright (c) 2011 Gary Court');
	expect(notices).not.toContain('node_modules');
});

test('a package with no licence text stops the build', () => {
	const bare = join(folder, 'node_modules/@maker/bare');
	mkdirSync(bare, { recursive: true });
	writeFileSync(join(bare, 'package.json'), '{"name":"@maker/bare","version":"1.2.3"}');
	const message = 'hold code of @maker/bare, and no licence text was found';
	expect(() => mapNotices([`${bare}/index.js`])).toThrow(message);
	writeFileSync(join(bare, 'README.md'), '# Bare\n\n## License\n\nMIT\n');
	expect(() => mapNotices([`${bare}/index.js`])).toThrow(message);
});

test('the worker and its shared code must be two files', () => {
	const files = ['_app/workers/worker.js', '_app/workers/shared.js'];
	expect(() => checkMapFiles([...files, '_app/chunks/map.js'])).not.toThrow();
	expect(() => checkMapFiles(files.slice(1))).toThrow('the build made 1: _app/workers/shared.js');
	expect(() => checkMapFiles([])).toThrow('the build made 0: none');
});
