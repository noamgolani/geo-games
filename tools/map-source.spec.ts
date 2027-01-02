import {
	cpSync,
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
import { checkMapFiles, checkMapSource, mapLicence, withoutDecoder } from './map-source.ts';

const installed = realpathSync(`${import.meta.dirname}/../node_modules/maplibre-gl`);
const folder = realpathSync(mkdtempSync(join(tmpdir(), 'map-source-')));
const copy = join(folder, 'maplibre-gl');
const decoderUsers = ['source/vector_tile_worker_source.ts', 'data/feature_index.ts'];

cpSync(`${installed}/src`, `${copy}/src`, { recursive: true });
cpSync(`${installed}/dist/maplibre-gl-worker.mjs`, `${copy}/dist/maplibre-gl-worker.mjs`);

afterAll(() => rmSync(folder, { recursive: true }));

test('the installed MapLibre has every part the build names', () => {
	expect(() => checkMapSource(`${installed}/src`)).not.toThrow();
	expect(mapLicence(`${installed}/src`)).toContain('3-Clause BSD');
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

test('the worker and its shared code must be two files', () => {
	const files = ['_app/workers/worker.js', '_app/workers/shared.js'];
	expect(() => checkMapFiles([...files, '_app/chunks/map.js'])).not.toThrow();
	expect(() => checkMapFiles(files.slice(1))).toThrow('the build made 1: _app/workers/shared.js');
	expect(() => checkMapFiles([])).toThrow('the build made 0: none');
});
