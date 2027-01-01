import { appendFileSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { brotliCompressSync, constants } from 'node:zlib';
import { checkSizes, groupSizes } from './sizes.ts';

const limitsFile = 'speed/size-limits.json';
const quality = { params: { [constants.BROTLI_PARAM_QUALITY]: 4 } };

const filesOf = (site: string) =>
	readdirSync(site, { recursive: true, encoding: 'utf8' })
		.filter((path) => statSync(join(site, path)).isFile())
		.map((path) => {
			const content = readFileSync(join(site, path));
			const sent = path.endsWith('.woff2') ? content : brotliCompressSync(content, quality);
			return { path, text: content.toString(), bytes: sent.length };
		});

const limits: Record<string, number> = JSON.parse(readFileSync(limitsFile, 'utf8'));
const rows = checkSizes(groupSizes(filesOf('build')), limits);
const table = [
	'| Built site | Brotli bytes | Limit | Result |',
	'|---|---|---|---|',
	...rows.map(
		({ group, bytes, limit, within }) =>
			`| ${group} | ${bytes} | ${limit} | ${within ? 'within' : '**fails**'} |`
	)
].join('\n');
console.log(table);
appendFileSync(process.env.GITHUB_STEP_SUMMARY ?? '/dev/null', `\n### Download size\n\n${table}\n`);

if (rows.some(({ within }) => !within)) {
	console.error(`A size is over its limit. Make it smaller, or raise the limit in ${limitsFile}.`);
	process.exitCode = 1;
}
