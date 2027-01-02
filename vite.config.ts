import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import { minifySync, type Plugin, type Rolldown, transformWithOxc } from 'vite';
import { defineConfig } from 'vitest/config';
import { devalueLeft } from './tools/devalue-left.ts';
import { checkMapFiles, checkMapSource, mapLicence, withoutDecoder } from './tools/map-source.ts';
import { withoutUnused } from './tools/unused-kit.ts';

const [, recovery = ''] =
	/<script>(.*?)<\/script>/su.exec(readFileSync('src/app.html', 'utf8')) ?? [];
const language = readFileSync('src/language.js', 'utf8');
const firstScript = minifySync('first.js', recovery + language).code.trim();
const firstScriptHash = createHash('sha256').update(firstScript).digest('base64');

const commit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();

const boards = process.env.BOARDS === 'on';
const published = process.env.MAP_FILES === 'published';

const withoutTileDecoder = (): Plugin => ({
	name: 'without-tile-decoder',
	apply: 'build',
	enforce: 'pre',
	transform: {
		filter: { id: /maplibre-gl.src.(source.vector_tile_worker_source|data.feature_index)\.ts$/u },
		handler: (code) => ({ code: withoutDecoder(code), map: null })
	}
});

const mapSource = `${import.meta.dirname}/node_modules/maplibre-gl/src`;

const mapPart = ({ moduleIds }: Rolldown.PreRenderedChunk) => {
	if (moduleIds.includes(`${mapSource}/source/worker.ts`)) return 'worker';
	const shared = moduleIds.includes(`${mapSource}/util/evented.ts`);
	return shared && !moduleIds.includes(`${mapSource}/index.ts`) ? 'shared' : undefined;
};

const mapClassFields = {
	typescript: { removeClassFieldsWithoutInitializer: true },
	assumptions: { setPublicClassFields: true }
};

const sharedMapCode = (): Plugin => {
	let worker = '';
	let licence = '';
	return {
		name: 'shared-map-code',
		apply: 'build',
		enforce: 'pre',
		buildStart() {
			checkMapSource(mapSource);
			licence = mapLicence(mapSource);
			if (this.environment.name === 'client')
				worker = this.emitFile({ type: 'chunk', id: `${mapSource}/source/worker.ts` });
		},
		outputOptions(options) {
			if (this.environment.name !== 'client') return options;
			const usual = options.chunkFileNames as (chunk: Rolldown.PreRenderedChunk) => string;
			return {
				...options,
				postBanner: ({ moduleIds }) =>
					moduleIds.some((id) => id.startsWith(mapSource)) ? licence : '',
				chunkFileNames: (chunk) => {
					const part = mapPart(chunk);
					return part ? `_app/immutable/workers/maplibre-gl-${part}.[hash].js` : usual(chunk);
				}
			};
		},
		resolveId: {
			filter: { id: /^maplibre-gl(\/dist\/maplibre-gl-worker\.mjs\?worker&url)?$/u },
			handler: (id) => (id === 'maplibre-gl' ? `${mapSource}/index.ts` : '\0map-worker')
		},
		load: {
			filter: { id: /^\0map-worker$|maplibre-gl.package\.json$/u },
			handler(id) {
				if (id.endsWith('.json'))
					return JSON.stringify({ version: JSON.parse(readFileSync(id, 'utf8')).version });
				const client = this.environment.name === 'client';
				return `export default ${client ? `import.meta.ROLLUP_FILE_URL_${worker}` : "''"}`;
			}
		},
		transform: {
			filter: { id: /maplibre-gl.src.+\.ts$/u },
			handler: (code, id) => transformWithOxc(code, id, mapClassFields)
		},
		generateBundle(_, bundle) {
			if (this.environment.name === 'client') checkMapFiles(Object.keys(bundle));
		}
	};
};

const withoutPublishedDecoder = (): Plugin => ({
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
	plugins: [
		...(published ? [withoutPublishedDecoder()] : [withoutTileDecoder(), sharedMapCode()]),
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
	worker: { plugins: () => (published ? [withoutPublishedDecoder()] : []) },
	define: { FIRST_SCRIPT: JSON.stringify(firstScript), BOARDS: JSON.stringify(boards) },
	environments: {
		client: {
			build: {
				modulePreload: boards
					? { resolveDependencies: (_, files) => files.filter((file) => /-gl-shared/u.test(file)) }
					: undefined,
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
