export default {
	plugins: ['stylelint-use-logical'],
	rules: {
		'csstools/use-logical': 'always'
	},
	overrides: [
		{
			files: ['**/*.svelte'],
			customSyntax: 'postcss-html',
			rules: {
				'color-no-hex': true,
				'color-named': 'never',
				'function-disallowed-list': ['rgb', 'rgba', 'hsl', 'hsla', 'hwb', 'lab', 'lch', 'oklch']
			}
		}
	]
};
