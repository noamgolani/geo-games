import { readFileSync } from 'node:fs';
import { setTimeout as pause } from 'node:timers/promises';
import { answerFault, brokenAtEnd, filesOf } from './page.ts';

const sites = ['https://rehov.app/', 'https://geo-games.pages.dev/'];
const seconds = Number(process.argv[2]);
const wanted =
	process.argv[3] === undefined
		? undefined
		: filesOf(readFileSync(process.argv[3], 'utf8')).version;

const log = (site: string, line: string) => {
	console.log(`${new Date().toISOString()} ${new URL(site).host} ${line}`);
};

const ask = async (url: URL | string, type: string) => {
	try {
		const response = await fetch(url, { signal: AbortSignal.timeout(10_000) });
		const body = await response.text();
		const fault = answerFault(
			{ status: response.status, type: response.headers.get('content-type') ?? '' },
			type
		);
		const ray = JSON.stringify(response.headers.get('cf-ray'));
		return { body, fault: fault && `${new URL(url).pathname} ${fault}, ray ${ray}` };
	} catch (error) {
		return {
			body: '',
			fault: `${new URL(url).pathname} gave no answer: ${JSON.stringify(String(error))}`
		};
	}
};

const pageFaults = async (site: string) => {
	const page = await ask(site, 'text/html');
	if (page.fault) return { faults: [page.fault] };
	const { scripts, styles, styled, version } = filesOf(page.body);
	const answers = await Promise.all([
		...styles.map((path) => ask(new URL(path, site), 'text/css')),
		...scripts.map((path) => ask(new URL(path, site), 'javascript'))
	]);
	const faults = answers.flatMap(({ fault }) => fault ?? []);
	if (!version) faults.push('the page has no app script');
	if (!styled) faults.push('the page has no styles');
	if (wanted && version !== wanted)
		faults.push(`the page is ${version}, not the deployed ${wanted}`);
	return { faults, version };
};

const serving = new Map<string, string>();

const poll = async (site: string, wait: number) => {
	await pause(wait);
	const { faults, version } = await pageFaults(site);
	for (const fault of faults) log(site, fault);
	if (version && version !== serving.get(site)) {
		serving.set(site, version);
		log(site, `serves ${version}`);
	}
	return faults;
};

const watch = async (site: string) => {
	const polls = await Promise.all(
		Array.from({ length: seconds * 2 }, (_, turn) => poll(site, turn * 500))
	);
	const faulty = polls.filter((faults) => faults.length > 0).length;
	log(site, `${polls.length} polls, ${faulty} with a fault`);
	return brokenAtEnd(polls) ? [new URL(site).host] : [];
};

const broken = (await Promise.all(sites.map((site) => watch(site)))).flat();
if (broken.length > 0) {
	console.error(
		`::error title=The live page is broken::${broken.join(', ')}: see the faults above.`
	);
	process.exitCode = 1;
}
