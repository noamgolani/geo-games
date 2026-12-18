import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vitest/config';

export default defineConfig({
	build: { minify: false, sourcemap: true },
	resolve: {
		alias: [
			{
				find: /^maplibre-gl$/u,
				replacement: `${import.meta.dirname}/node_modules/maplibre-gl/dist/maplibre-gl-dev.mjs`
			},
			{
				find: /^maplibre-gl\/dist\/maplibre-gl-worker\.mjs/u,
				replacement: `${import.meta.dirname}/node_modules/maplibre-gl/dist/maplibre-gl-worker-dev.mjs`
			}
		]
	},
	plugins: [
		sveltekit({
			compilerOptions: {
				runes: ({ filename }) =>
					filename.split(/[/\\]/u).includes('node_modules') ? undefined : true
			},
			adapter: adapter(),
			csp: {
				mode: 'hash',
				directives: {
					'default-src': ['self'],
					'script-src': ['self', 'https://static.cloudflareinsights.com/beacon.min.js'],
					'connect-src': ['self', 'https://cloudflareinsights.com'],
					'style-src': ['self'],
					'style-src-attr': ['unsafe-inline'],
					'worker-src': ['self'],
					'object-src': ['none'],
					'base-uri': ['none'],
					'form-action': ['self']
				}
			}
		})
	],
	test: {
		expect: { requireAssertions: true },
		environment: 'node',
		include: ['src/**/*.spec.ts', 'tools/**/*.spec.ts']
	}
});
