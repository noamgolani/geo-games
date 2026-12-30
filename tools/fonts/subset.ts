import { execFileSync } from 'node:child_process';
import { copyFileSync } from 'node:fs';

const characters = 'U+20-7E,U+A0,U+B7,U+2010-2015,U+2018-201E,U+2026';
const features = 'ccmp,kern,liga,locl,mark,mkmk,tnum';

for (const [family, weight] of [
	['frank-ruhl-libre', 500],
	['ibm-plex-sans-hebrew', 400],
	['ibm-plex-sans-hebrew', 600]
]) {
	copyFileSync(`node_modules/@fontsource/${family}/LICENSE`, `src/lib/fonts/${family}-OFL.txt`);
	execFileSync(
		'uv',
		[
			'run',
			'--no-project',
			'--with',
			'fonttools==4.69.1',
			'--with',
			'brotli==1.2.1',
			'pyftsubset',
			`node_modules/@fontsource/${family}/files/${family}-latin-${weight}-normal.woff2`,
			`--unicodes=${characters}`,
			`--layout-features=${features}`,
			'--flavor=woff2',
			`--output-file=src/lib/fonts/${family}-latin-${weight}.woff2`
		],
		{ stdio: 'inherit' }
	);
}
