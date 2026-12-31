import { appendFileSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { brotliCompressSync, constants } from 'node:zlib';
import { checkSizes, groupSizes, limitsWithBoards } from './sizes.ts';

const limitsFile = 'speed/size-limits.json';
const quality = { params: { [constants.BROTLI_PARAM_QUALITY]: 4 } };

const sizesOf = (site: string) =>
	groupSizes(
		readdirSync(site, { recursive: true, encoding: 'utf8' })
			.filter((path) => statSync(join(site, path)).isFile())
			.map((path) => {
				const content = readFileSync(join(site, path));
				const sent = path.endsWith('.woff2') ? content : brotliCompressSync(content, quality);
				return { path, text: content.toString(), bytes: sent.length };
			})
	);

const { Boards, ...limits }: Record<string, number> = JSON.parse(readFileSync(limitsFile, 'utf8'));
const live = sizesOf('build');
const checked = [
	{ title: 'Built site', rows: checkSizes(live, limits) },
	{
		title: 'With boards on',
		rows: checkSizes(sizesOf('build-boards'), limitsWithBoards({ ...limits, Boards }, live))
	}
];

const tables = checked
	.map(({ title, rows }) =>
		[
			`| ${title} | Brotli bytes | Limit | Result |`,
			'|---|---|---|---|',
			...rows.map(
				({ group, bytes, limit, within }) =>
					`| ${group} | ${bytes} | ${limit} | ${within ? 'within' : '**fails**'} |`
			)
		].join('\n')
	)
	.join('\n\n');
console.log(tables);
appendFileSync(
	process.env.GITHUB_STEP_SUMMARY ?? '/dev/null',
	`\n### Download size\n\n${tables}\n`
);

if (checked.flatMap(({ rows }) => rows).some(({ within }) => !within)) {
	console.error(`A size is over its limit. Make it smaller, or raise the limit in ${limitsFile}.`);
	process.exitCode = 1;
}
