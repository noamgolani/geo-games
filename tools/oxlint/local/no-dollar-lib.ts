import { defineRule } from '@oxlint/plugins';

export default defineRule({
	create: (context) => ({
		ImportDeclaration(node) {
			const path = node.source.value;
			if (path === '$lib' || path.startsWith('$lib/'))
				context.report({ node: node.source, message: "Import from '#lib/…', not '$lib'." });
		}
	})
});
