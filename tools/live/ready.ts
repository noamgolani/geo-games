import { readFileSync } from 'node:fs';
import { setTimeout as pause } from 'node:timers/promises';
import { ask, log, sites } from './ask.ts';
import { settles } from './page.ts';

const files = process.argv.slice(2);
const version = readFileSync('build/_app/version.json', 'utf8');

const siteFaults = async (site: string) => {
	const [marker, ...answers] = await Promise.all(
		['/_app/version.json', ...files].map((path) => ask(new URL(path, site), ''))
	);
	const faults = answers.flatMap(({ fault }) => fault ?? []);
	if (marker?.body.toString() !== version) faults.push('/_app/version.json is not the new one');
	if (faults[0]) log(site, `${faults.length} faults, the first: ${faults[0]}`);
	return faults;
};

const round = async () => {
	const [faults] = await Promise.all([
		Promise.all(sites.map((site) => siteFaults(site))),
		pause(500)
	]);
	return faults.flat();
};

const started = Date.now();
const ready = await settles(round, 60, started + 150_000);
const waited = `${Math.round((Date.now() - started) / 1000)} seconds`;
if (ready) console.log(`The new files answered on both addresses. Waited ${waited}.`);
else {
	console.log(
		`::error title=The new page was not deployed::After ${waited} the new files did not yet answer for 30 seconds in a row on both addresses. The version before is still live.`
	);
	process.exitCode = 1;
}
