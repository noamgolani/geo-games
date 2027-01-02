import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import { minifySync, type Plugin } from 'vite';
import { defineConfig } from 'vitest/config';
import { devalueLeft } from './tools/devalue-left.ts';
import { withoutUnused } from './tools/unused-kit.ts';

const [, recovery = ''] =
	/<script>(.*?)<\/script>/su.exec(readFileSync('src/app.html', 'utf8')) ?? [];
const language = readFileSync('src/language.js', 'utf8');
const firstScript = minifySync('first.js', recovery + language).code.trim();
const firstScriptHash = createHash('sha256').update(firstScript).digest('base64');

const commit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();

const boards = process.env.BOARDS === 'on';

const withoutTileDecoder = (): Plugin => ({
	name: 'without-tile-decoder',
	apply: 'build',
	transform: {
		filter: { id: /maplibre-gl(-worker)?\.mjs$/u },
		handler(code) {
			const smaller = code.replaceAll(
				/[\w.]+\.encoding===`mlt`\?new \w+\([\w.]+\)(\.layers)?:/gu,
				''
			);
			if (smaller === code) this.error('The MapLibre Tile decoder is not where it was');
			return { code: smaller, map: null };
		}
	}
});

const withoutDevalue = (): Plugin => ({
	name: 'without-devalue',
	apply: 'build',
	enforce: 'pre',
	applyToEnvironment: ({ name }) => name === 'client',
	resolveId: {
		filter: { id: /^devalue$/u },
		handler: () => `${import.meta.dirname}/src/history-state.ts`
	},
	generateBundle(_, bundle) {
		for (const file of Object.values(bundle))
			if (file.type === 'chunk' && devalueLeft(file.code))
				this.error(`devalue is back in the browser script ${file.fileName}`);
	}
});

const withoutUnusedKit = (): Plugin => {
	let found = false;
	return {
		name: 'without-unused-kit',
		apply: 'build',
		applyToEnvironment: ({ name }) => name === 'client',
		transform: {
			order: 'pre',
			filter: { id: /@sveltejs.kit.src.runtime.client.client\.js$/u },
			handler(code) {
				found = true;
				return { code: withoutUnused(code), map: null };
			}
		},
		generateBundle() {
			if (!found) this.error("SvelteKit's client.js is not where it was");
		}
	};
};

export default defineConfig({
	preview: { cors: false },
	worker: { plugins: () => [withoutTileDecoder()] },
	plugins: [
		withoutTileDecoder(),
		withoutDevalue(),
		withoutUnusedKit(),
		sveltekit({
			compilerOptions: {
				cssHash: ({ name }) => name.replace('+', ''),
				runes: ({ filename }) =>
					filename.split(/[/\\]/u).includes('node_modules') ? undefined : true
			},
			adapter: adapter({ pages: process.env.BUILD_TO ?? (boards ? 'build-boards' : 'build') }),
			version: { name: commit },
			inlineStyleThreshold: Infinity,
			csp: {
				mode: 'hash',
				directives: {
					'default-src': ['self'],
					'script-src': [
						'self',
						'https://static.cloudflareinsights.com/beacon.min.js',
						'https://static.cloudflareinsights.com/beacon.min.js/',
						`sha256-${firstScriptHash}`
					],
					'connect-src': ['self', 'https://cloudflareinsights.com'],
					'img-src': ['self', 'data:'],
					'style-src': ['self'],
					'style-src-attr': ['unsafe-inline'],
					'worker-src': ['self'],
					'object-src': ['none'],
					'base-uri': ['none'],
					'form-action': ['none']
				}
			}
		})
	],
	define: { FIRST_SCRIPT: JSON.stringify(firstScript), BOARDS: JSON.stringify(boards) },
	environments: {
		client: {
			build: {
				modulePreload: boards ? { resolveDependencies: () => [] } : undefined,
				rolldownOptions: {
					output: {
						codeSplitting: {
							groups: [
								{
									name: 'svelte',
									test: /node_modules.(svelte|esm-env)/u,
									tags: ['$initial'],
									priority: 2
								},
								{ name: 'payload', test: /client.payload/u, priority: 2 },
								{
									name: 'kit',
									test: /@sveltejs.kit.src.(?!runtime.(client.(entry|payload)|components))/u,
									priority: 1
								},
								{ name: 'game', test: /src.(lib|routes)/u, tags: ['$initial'] }
							]
						}
					}
				}
			}
		}
	},
	test: {
		expect: { requireAssertions: true },
		environment: 'node',
		include: [
			'src/**/*.spec.ts',
			'server/**/*.spec.ts',
			'tools/**/*.spec.ts',
			'phones/**/*.spec.ts'
		],
		coverage: {
			include: ['src/**/*.{ts,svelte}'],
			reporter: ['text'],
			thresholds: { statements: 66, branches: 67, functions: 76, lines: 66 }
		}
	}
});
