import { appendFileSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { brotliCompressSync, constants } from 'node:zlib';
import { checkSizes, firstLoadLengths, groupSizes } from './sizes.ts';

const limitsFile = 'speed/size-limits.json';
const quality = { params: { [constants.BROTLI_PARAM_QUALITY]: 4 } };

const filesOf = (site: string) =>
	readdirSync(site, { recursive: true, encoding: 'utf8' })
		.filter((path) => statSync(join(site, path)).isFile())
		.map((path) => {
			const content = readFileSync(join(site, path));
			const sent = path.endsWith('.woff2') ? content : brotliCompressSync(content, quality);
			return { path, text: content.toString(), bytes: sent.length, length: content.length };
		});

const { Boards, ...limits }: Record<string, number> = JSON.parse(readFileSync(limitsFile, 'utf8'));
const live = filesOf('build');
const withBoards = filesOf('build-boards');
const checked = [
	{ title: 'Built site | Brotli bytes | Limit', rows: checkSizes(groupSizes(live), limits) },
	{
		title: 'With boards on | Brotli bytes | Limit',
		rows: checkSizes(groupSizes(withBoards), { ...limits, Boards })
	},
	{
		title: 'First load with boards on | Uncompressed bytes | With boards off',
		rows: checkSizes(firstLoadLengths(withBoards), Object.fromEntries(firstLoadLengths(live)))
	}
];

const unpacked = groupSizes(withBoards, 'length').get('Boards');
const tables = `${checked
	.map(({ title, rows }) =>
		[
			`| ${title} | Result |`,
			'|---|---|---|---|',
			...rows.map(
				({ group, bytes, limit, within }) =>
					`| ${group} | ${bytes} | ${limit} | ${within ? 'within' : '**fails**'} |`
			)
		].join('\n')
	)
	.join('\n\n')}\n\nBoards, unpacked bytes, no limit: ${unpacked}`;
console.log(tables);
appendFileSync(
	process.env.GITHUB_STEP_SUMMARY ?? '/dev/null',
	`\n### Download size\n\n${tables}\n`
);

if (checked.flatMap(({ rows }) => rows).some(({ within }) => !within)) {
	console.error(
		`A size is over its limit. Make it smaller, or raise the limit in ${limitsFile}. Boards may add nothing to the first load.`
	);
	process.exitCode = 1;
}
