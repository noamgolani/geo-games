import {
	appendFileSync,
	cpSync,
	existsSync,
	globSync,
	mkdirSync,
	rmSync,
	writeFileSync
} from 'node:fs';
import { dirname, join } from 'node:path';
import { ask, sites } from './ask.ts';
import { filesOf, gather, linksIn } from './page.ts';

const livePage = async () => {
	const pages = await Promise.all(sites.map((site) => ask(site, 'text/html')));
	for (const { fault } of pages) if (fault) throw new Error(fault);
	const [version, ...others] = pages.map(({ body }) => filesOf(body.toString()).version);
	if (!version || others.some((other) => other !== version))
		throw new Error(`the addresses serve different versions: ${[version, ...others].join(', ')}`);
	const from = sites.at(-1) ?? '';
	const page = await ask(from, 'text/html');
	if (page.fault || filesOf(page.body.toString()).version !== version)
		throw new Error('the live page changed while it was read');
	const files = await gather(
		(path) => ask(new URL(path, from), ''),
		linksIn(page.body.toString(), '/')
	);
	return { page: page.body, files };
};

const prepare = async () => {
	const { page, files } = await livePage();
	const added = globSync('build/_app/immutable/**/*.*')
		.map((file) => file.replace(/^build/u, ''))
		.filter((path) => !files.has(path));
	for (const [path, body] of files) {
		const file = join('build', path);
		if (existsSync(file)) continue;
		mkdirSync(dirname(file), { recursive: true });
		writeFileSync(file, body);
	}
	console.log(`The live page has ${files.size} hashed files. New in this build: ${added.length}.`);
	if (added.length === 0) return;
	rmSync('build-first', { recursive: true, force: true });
	cpSync('build', 'build-first', { recursive: true });
	writeFileSync('build-first/index.html', page);
	appendFileSync(process.env.GITHUB_OUTPUT ?? '/dev/null', `new=${added.join(' ')}\n`);
};

try {
	await prepare();
} catch (error) {
	console.log(
		`::warning title=Deployed in one step::The live page could not be read whole, so the new page goes out together with its files. ${String(error)}`
	);
}
