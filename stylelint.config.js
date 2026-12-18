export default {
	plugins: ['stylelint-use-logical'],
	rules: {
		'csstools/use-logical': 'always'
	},
	overrides: [{ files: ['**/*.svelte'], customSyntax: 'postcss-html' }]
};
