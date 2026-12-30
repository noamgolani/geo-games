import { execFileSync } from 'node:child_process';
import { copyFileSync } from 'node:fs';

const characters = 'U+20-7E,U+A0,U+B7,U+2010-2015,U+2018-201E,U+2026';
const features = 'ccmp,kern,liga,locl,mark,mkmk,tnum';

const run = (...command: string[]) =>
	execFileSync(
		'uv',
		['run', '--no-project', '--with', 'fonttools==4.69.1', '--with', 'brotli==1.2.1', ...command],
		{ stdio: 'inherit' }
	);

for (const [source, weight, name] of [
	['frank-ruhl-libre', 500, 'frank-ruhl-libre'],
	['ibm-plex-sans-hebrew', 400, 'rehov-sans'],
	['ibm-plex-sans-hebrew', 600, 'rehov-sans']
]) {
	const cut = `src/lib/fonts/${name}-latin-${weight}.woff2`;
	copyFileSync(`node_modules/@fontsource/${source}/LICENSE`, `src/lib/fonts/${name}-OFL.txt`);
	run(
		'pyftsubset',
		`node_modules/@fontsource/${source}/files/${source}-latin-${weight}-normal.woff2`,
		`--unicodes=${characters}`,
		`--layout-features=${features}`,
		'--flavor=woff2',
		`--output-file=${cut}`
	);
	if (name !== source) run('python', 'tools/fonts/rename.py', cut);
}
