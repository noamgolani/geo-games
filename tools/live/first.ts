import { appendFileSync, cpSync, existsSync, globSync, readFileSync, rmSync } from 'node:fs';
import { ask, sites } from './ask.ts';
import { namedIn } from './page.ts';

const hashed = '_app/immutable';
const hashedIn = (folder: string) => globSync(`${hashed}/**/*.*`, { cwd: folder });

const isLive = async (page: string) => {
	const answers = await Promise.all(sites.map((site) => ask(site, 'text/html')));
	return answers.every(({ body }) => namedIn(body) === namedIn(page));
};

const whyInOneStep = async () => {
	if (!existsSync('build-live'))
		return 'The live version was not built again, see the job "Live version".';
	const old = new Set(hashedIn('build-live'));
	const added = hashedIn('build').filter((file) => !old.has(file));
	cpSync(`build-live/${hashed}`, `build/${hashed}`, { recursive: true, force: false });
	console.log(`The live version has ${old.size} hashed files. New in this build: ${added.length}.`);
	if (added.length === 0) return;
	if (!(await isLive(readFileSync('build-live/index.html', 'utf8'))))
		return 'The live page names other files than the page built again from its commit.';
	rmSync('build-first', { recursive: true, force: true });
	cpSync('build-live', 'build-first', { recursive: true });
	cpSync(`build/${hashed}`, `build-first/${hashed}`, { recursive: true });
	cpSync('build/_app/version.json', 'build-first/_app/next.json');
	const paths = added.map((file) => `/${file}`).join(' ');
	appendFileSync(process.env.GITHUB_OUTPUT ?? '/dev/null', `new=${paths}\n`);
};

const reason = await whyInOneStep();
if (reason) console.log(`::warning title=Deployed in one step::${reason}`);
