import { createHash } from 'node:crypto';
import { globSync, readFileSync } from 'node:fs';
import { afterEach, expect, test, vi } from 'vitest';
import { withoutUnused } from './unused-kit.ts';

const kit = `${import.meta.dirname}/../node_modules/@sveltejs/kit/src/runtime/client`;
const client = readFileSync(`${kit}/client.js`, 'utf8');

const functionIn = (name: string) => {
	const from = client.indexOf(`\nfunction ${name}(`);
	return client.slice(from, client.indexOf('\n}\n', from));
};

const bodyHash = (name: string) =>
	createHash('sha256').update(functionIn(name)).digest('hex').slice(0, 16);

const link = (asked: [string, string][] = []) => {
	const attributes = new Map(asked);
	return { getAttribute: (name: string) => attributes.get(name) ?? null, parentNode: null };
};

afterEach(() => vi.unstubAllGlobals());

test('the build takes the start of link preloading and both snapshot steps out of SvelteKit', () => {
	const cut = withoutUnused(client);
	expect(client.match(/setup_preload\(\)/gu)).toHaveLength(2);
	expect(cut.match(/setup_preload\(\)/gu)).toHaveLength(1);
	expect(client).toContain('snapshot?.restore(');
	expect(cut).not.toContain('snapshot?.restore(');
	expect(cut).not.toContain('some((c) => c?.snapshot)');
});

test.each(['setup_preload();', 'c?.snapshot)', 'snapshot?.restore('])(
	'the build stops when a new SvelteKit has changed %s or has it twice',
	(part) => {
		expect(() => withoutUnused(client.replace(part, 'changed'))).toThrow('SvelteKit changed');
		expect(() => withoutUnused(client + client)).toThrow('SvelteKit changed');
	}
);

test('the code left out is the code that was read: after a SvelteKit upgrade read it again, then change the hash', () => {
	expect({
		setup_preload: bodyHash('setup_preload'),
		capture_snapshot: bodyHash('capture_snapshot'),
		restore_snapshot: bodyHash('restore_snapshot')
	}).toEqual({
		setup_preload: '4edc759f75aa8a30',
		capture_snapshot: '9465239344f2a70d',
		restore_snapshot: '2095f5c925033745'
	});
});

test('SvelteKit preloads nothing for a link that does not ask for it', async () => {
	vi.stubGlobal('location', { origin: 'https://rehov.app' });
	vi.stubGlobal('document', { documentElement: {} });
	const { get_router_options: options } = await import(`${kit}/utils.js`);
	const never = -1;
	expect(options(link())).toMatchObject({ preload_code: never, preload_data: never });
	expect(options(link([['data-sveltekit-preload-data', 'tap']])).preload_data).toBeGreaterThan(
		never
	);
});

test('nothing in the game asks SvelteKit to preload a link', () => {
	const files = globSync('src/**/*.{ts,js,svelte,html}', { exclude: ['src/**/*.spec.ts'] });
	expect(files).toEqual(expect.arrayContaining(['src/app.html', 'src/routes/+page.svelte']));
	expect(
		files.filter((file) =>
			/sveltekit-preload|preloadData|preloadCode/u.test(readFileSync(file, 'utf8'))
		)
	).toEqual([]);
});
