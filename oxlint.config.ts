import { defineConfig } from 'oxlint';

export default defineConfig({
	plugins: ['eslint', 'typescript', 'unicorn', 'oxc', 'import', 'promise', 'vitest'],
	jsPlugins: [{ name: 'local', specifier: './tools/oxlint/local/index.ts' }],
	categories: {
		correctness: 'error',
		suspicious: 'error',
		pedantic: 'error',
		perf: 'error'
	},
	rules: {
		'local/no-dollar-lib': 'error',
		'import/no-unassigned-import': ['error', { allow: ['**/*.css'] }]
	},
	overrides: [{ files: ['tools/oxlint/**/*.spec.ts'], rules: { 'vitest/valid-title': 'off' } }],
	ignorePatterns: ['static', 'data']
});
