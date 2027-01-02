import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { cacheFaults } from './cache-faults.ts';

const headers = readFileSync('static/_headers', 'utf8');

const hashed = [
	'/_app/immutable/chunks/2ycl7A5q.js',
	'/_app/immutable/nodes/2.CURvFde9.js',
	'/_app/immutable/workers/maplibre-gl-worker-jh4wzPN8.js',
	'/_app/immutable/assets/ibm-plex-sans-hebrew-hebrew-600-normal.C_LU4WLU.woff2',
	'/_app/immutable/assets/streets.4rNlPuHW.json'
];

const unhashed = [
	'/',
	'/favicon.svg',
	'/streets.json',
	'/places.json',
	'/landmarks.json',
	'/map-notices.txt',
	'/_app/version.json',
	'/404.html'
];

test('static/_headers gives a long cache to hashed files and to no other file', () => {
	expect(cacheFaults(headers, [...hashed, ...unhashed])).toEqual([]);
});

test('a hashed file with no long cache is a fault', () => {
	expect(cacheFaults('/*\n  X-Frame-Options: DENY', [...hashed, ...unhashed])).toEqual(hashed);
});

test('a long cache on an unhashed file is a fault', () => {
	const everywhere = '/*\n  Cache-Control: public, max-age=31536000, immutable';
	expect(cacheFaults(everywhere, [...hashed, ...unhashed])).toEqual(unhashed);
	expect(cacheFaults(headers, ['/_app/immutable/places.json'])).toEqual([
		'/_app/immutable/places.json'
	]);
});

test('two rules on one file are a fault, because Cloudflare joins their values', () => {
	expect(cacheFaults(`/*\n  Cache-Control: no-cache\n\n${headers}`, hashed)).toEqual(hashed);
});
