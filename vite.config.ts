import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vitest/config';

const [, recovery = ''] =
	/<script>(.*?)<\/script>/su.exec(readFileSync('src/app.html', 'utf8')) ?? [];
const recoveryHash = createHash('sha256').update(recovery).digest('base64');

export default defineConfig({
	plugins: [
		sveltekit({
			compilerOptions: {
				cssHash: ({ name }) => name.replace('+', ''),
				runes: ({ filename }) =>
					filename.split(/[/\\]/u).includes('node_modules') ? undefined : true
			},
			adapter: adapter(),
			inlineStyleThreshold: Infinity,
			csp: {
				mode: 'hash',
				directives: {
					'default-src': ['self'],
					'script-src': [
						'self',
						'https://static.cloudflareinsights.com/beacon.min.js',
						'https://static.cloudflareinsights.com/beacon.min.js/',
						`sha256-${recoveryHash}`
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
