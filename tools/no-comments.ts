import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import type { Node } from 'typescript';

const excludedPaths = ['tools/oxlint/anti-slop/'];
const checkedFile = /\.(?:[cm]?[jt]s|svelte|css)$/u;
const silencing =
	/(?:es|ox|style)lint-(?:disable|enable)|@ts-(?:ignore|expect-error|nocheck)|svelte-ignore|prettier-ignore/u;
const advice =
	'comments are not allowed. Say it in the code instead, with a clearer name or a test. Record a known shortcut as a Linear ticket.';
const silencingAdvice =
	'lint-silencing comments are not allowed. Fix the code, or switch the rule off for the whole file in the lint config.';

async function scriptComments(path: string, text: string) {
	const ts = (await import('typescript')).default;
	const file = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true);
	const found = new Map<number, number>();
	const visit = (node: Node) => {
		for (const range of [
			...(ts.getLeadingCommentRanges(text, node.pos) ?? []),
			...(ts.getTrailingCommentRanges(text, node.pos) ?? [])
		])
			found.set(range.pos, range.end);
		if (node.kind !== ts.SyntaxKind.JSDoc) for (const child of node.getChildren(file)) visit(child);
	};
	visit(file);
	return found;
}

async function svelteComments(path: string, text: string) {
	const { parse, parseCss } = await import('svelte/compiler');
	const found = new Map<number, number>();
	if (path.endsWith('.css')) {
		for (const comment of parseCss(text).comments) found.set(comment.start, comment.end);
		return found;
	}
	const ast = parse(text, { modern: true });
	for (const comment of [...ast.comments, ...(ast.css?.comments ?? [])])
		found.set(comment.start, comment.end);
	JSON.stringify(ast.fragment, (_key, node) => {
		if (node?.type === 'Comment') found.set(node.start, node.end);
		return node instanceof Object ? node : null;
	});
	return found;
}

async function findComments(path: string, text: string) {
	const found = await (/\.(?:svelte|css)$/u.test(path) ? svelteComments : scriptComments)(
		path,
		text
	);
	return [...found]
		.toSorted(([a], [b]) => a - b)
		.map(
			([start, end]) =>
				`${path}:${text.slice(0, start).split('\n').length}: ${silencing.test(text.slice(start, end)) ? silencingAdvice : advice}`
		);
}

const paths =
	process.argv.length > 2
		? process.argv.slice(2)
		: execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], {
				encoding: 'utf8'
			}).split('\n');
const checked = paths.filter(
	(path) =>
		checkedFile.test(path) &&
		existsSync(path) &&
		!excludedPaths.some((excluded) => path.startsWith(excluded))
);
const problems = (
	await Promise.all(checked.map((path) => findComments(path, readFileSync(path, 'utf8'))))
).flat();
if (problems.length > 0) {
	console.error(problems.join('\n'));
	process.exitCode = 1;
}
