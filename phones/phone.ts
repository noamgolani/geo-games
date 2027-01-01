import { once } from 'node:events';
import { appendFileSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { json } from 'node:stream/consumers';
import { setTimeout as wait } from 'node:timers/promises';
import type { Map } from 'maplibre-gl';
import type { Path } from './fingers.ts';
import type { Point } from './verdict.ts';

type Wanted = {
	capabilities: { alwaysMatch: Record<string, string | number | boolean | undefined> };
};

type Answer<T> = { value: T & { error?: string; message?: string } };

export const newSession = async <T>(address: string, wanted: Wanted): Promise<T> => {
	const asked = request(address, {
		method: 'POST',
		headers: { 'content-type': 'application/json' }
	});
	asked.end(JSON.stringify(wanted));
	const [response] = await once(asked, 'response');
	const { value } = (await json(response)) as Answer<T>;
	if (response.statusCode !== 200) throw new Error(`POST : ${value.error}: ${value.message}`);
	return value;
};

export type Phone = {
	name: string;
	about: string;
	address: string;
	run: <T>(script: () => T) => Promise<T>;
	open: (link?: string) => Promise<void>;
	tapTextBox: () => Promise<void>;
	keyboardShown: () => Promise<boolean>;
	formBar?: () => Promise<number>;
	type: (name: string) => Promise<void>;
	tapKeys?: (name: string) => Promise<void>;
	swipeUp: () => Promise<void>;
	fingers: (paths: Path[]) => Promise<void>;
	leaveApp: (meanwhile: () => Promise<boolean>) => Promise<void>;
	screenshot: () => Promise<Buffer>;
	placeAt: (point: Point) => void;
	tapButton: (label: string) => Promise<void>;
	locationQuestion: () => Promise<{ text: string; allow: () => Promise<void> } | null>;
};

export const screen = () => {
	const viewport = visualViewport;
	const box = document.querySelector('#guess')?.getBoundingClientRect();
	const map = document.querySelector('.map')?.getBoundingClientRect();
	if (!viewport || !box || !map) return null;
	return {
		visible: Math.round(viewport.height),
		textBox: Math.round(box.top - viewport.offsetTop),
		textBoxEnd: Math.round(box.bottom - viewport.offsetTop),
		scrolled: Math.round(scrollY + viewport.offsetTop),
		mapTop: Math.round(map.top - viewport.offsetTop),
		mapBottom: Math.round(map.bottom - viewport.offsetTop)
	};
};

export const textInBox = () => {
	const box = document.activeElement;
	return box instanceof HTMLInputElement ? box.value : null;
};

const mapStill = () => {
	const element = document.querySelector<HTMLElement & { map?: Map }>('.map');
	return Boolean(element?.map) && element?.ariaBusy === 'false' && !element.map?.isMoving();
};

export const until = async <T>(what: string, ask: () => Promise<T>, seconds = 60) => {
	const end = Date.now() + seconds * 1000;
	for (;;) {
		const answer = await ask();
		if (answer) return answer;
		if (Date.now() > end) throw new Error(`Waited ${seconds} seconds for this: ${what}`);
		await wait(500);
	}
};

export const keep = async (
	phone: Pick<Phone, 'address' | 'run'>,
	save: () => string,
	seconds = 20
) => {
	let origin = '';
	await until(
		`the page is at ${phone.address}`,
		async () => {
			origin = await phone.run(save).catch(String);
			if (origin === phone.address) return true;
			console.log(`Saved at "${origin}", not yet at "${phone.address}"`);
			return false;
		},
		seconds
	).catch((error) => {
		throw new Error(`The page that saves is at "${origin}", not at "${phone.address}"`, {
			cause: error
		});
	});
};

export const settled = async (phone: Phone) => {
	await until('the map stops moving', () => phone.run(mapStill), 90);
	await wait(1000);
	await until('the map stays still', () => phone.run(mapStill), 90);
	return until('the page is measured', () => phone.run(screen));
};

export type Picture = (what: string) => Promise<void>;

export const pictures =
	(phone: Phone, part: string): Picture =>
	async (what) => {
		console.log(new Date().toISOString(), part, what);
		writeFileSync(`phones/results/${phone.name}-${part}-${what}.png`, await phone.screenshot());
	};

export const publish = <T extends { faults: string[] }>(phone: Phone, part: string, result: T) => {
	const report = JSON.stringify(result, null, '\t');
	console.log(report);
	writeFileSync(`phones/results/${phone.name}-${part}.json`, report);
	if (process.env.GITHUB_STEP_SUMMARY)
		appendFileSync(process.env.GITHUB_STEP_SUMMARY, `\`\`\`json\n${report}\n\`\`\`\n`);
	return result.faults.map((fault) => `${part}: ${fault}`);
};
