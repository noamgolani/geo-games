import { defineConfig } from 'oxlint';

export default defineConfig({
	plugins: ['eslint', 'typescript', 'unicorn', 'oxc', 'import', 'promise', 'vitest'],
	jsPlugins: [
		{ name: 'local', specifier: './tools/oxlint/local/index.ts' },
		{ name: 'anti-slop', specifier: './tools/oxlint/anti-slop/index.ts' }
	],
	categories: {
		correctness: 'error',
		suspicious: 'error',
		pedantic: 'error',
		perf: 'error'
	},
	rules: {
		'local/no-dollar-lib': 'error',
		'import/no-unassigned-import': ['error', { allow: ['**/*.css'] }],
		'anti-slop/no-chained-type-assertions': 'error',
		'anti-slop/no-conditional-empty-object-spread': 'error',
		'anti-slop/no-known-value-widening': 'error',
		'anti-slop/no-module-mocking': 'error',
		'anti-slop/no-object-parameters': 'error',
		'anti-slop/no-reflect-apply': 'error',
		'anti-slop/no-reflect-get': 'error',
		'anti-slop/no-runtime-typeof': 'error',
		'anti-slop/no-shape-in-symbol-names': 'error',
		'anti-slop/no-unknown-parameters': 'error',
		'anti-slop/no-unknown-returns': 'error',
		'anti-slop/no-unknown-type-aliases': 'error'
	},
	overrides: [
		{ files: ['tools/oxlint/**/*.spec.ts'], rules: { 'vitest/valid-title': 'off' } },
		{ files: ['speed/*.spec.ts', 'phones/*.ts'], rules: { 'no-await-in-loop': 'off' } }
	],
	ignorePatterns: ['data', 'tools/oxlint/anti-slop']
});
