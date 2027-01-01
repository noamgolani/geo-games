import { expect, test } from 'vitest';
import { countRequests } from './requests.ts';

const files = [
	'/_app/immutable/nodes/2.abc.js',
	...['areas', 'landmarks', 'neighbourhoods', 'places', 'streets', 'trees'].map(
		(name) => `/_app/immutable/assets/${name}.C--kOi92.json`
	),
	'/_app/immutable/workers/maplibre-gl-worker-hormvsGP.js'
];

const visit = async (name: 'during' | 'after', paths: string[]) => {
	const site = countRequests(() => Promise.resolve(new Response('0123456789')));
	const answers = await Promise.all(paths.map((path) => site.answer(`/${name}${path}`)));
	const bodies = await Promise.all(answers.map((answer) => answer.text()));
	expect(new Set(bodies)).toEqual(new Set(['0123456789']));
	return site.faults(name);
};

test.each(['during', 'after'] as const)(
	'a file the %s page asks for twice is a fault, and one request each is none',
	async (name) => {
		const [, , landmarks = ''] = files;
		const [once, twice] = await Promise.all([
			visit(name, files),
			visit(name, [...files, landmarks])
		]);
		expect(once).toEqual([]);
		expect(twice).toEqual([`${name}: landmarks was asked for 2 times, not once`]);
	},
	15_000
);
