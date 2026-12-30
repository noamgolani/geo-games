import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { ask, sites } from './ask.ts';
import { placeOf, shown } from './page.ts';

const mainUpTo = (end: string) =>
	execFileSync('git', ['rev-list', '--first-parent', end], { encoding: 'utf8' }).trim().split('\n');

const markers = await Promise.all(
	sites.map((site) => ask(new URL('/_app/version.json', site), 'json'))
);
const answers = markers.map(({ body, fault }) => fault ?? body);
const { commit, place } = placeOf(answers, mainUpTo('HEAD'), mainUpTo('origin/main'));
console.log(`The addresses answer ${answers.map((answer) => shown(answer)).join(' and ')}.`);
if (place === 'newer') {
	console.log(
		`::error title=A newer version is live::${commit} is live and comes after this commit on main, so nothing is deployed. To go back to an older version, merge a revert.`
	);
	process.exitCode = 1;
} else if (place === 'here') {
	console.log(`Live is ${commit}, a commit of main.`);
	appendFileSync(process.env.GITHUB_OUTPUT ?? '/dev/null', `commit=${commit}\n`);
} else console.log('That is not one commit of main, so it is not built again.');
