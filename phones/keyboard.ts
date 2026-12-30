import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { setTimeout as wait } from 'node:timers/promises';
import type { GeoJSONSource, Map } from 'maplibre-gl';
import { faults, mapInView, sorted } from './verdict.ts';

export type Phone = {
	name: string;
	about: string;
	known?: RegExp;
	run: <T>(script: () => T) => Promise<T>;
	tapTextBox: () => Promise<void>;
	keyboardShown: () => Promise<boolean>;
	type: (name: string) => Promise<void>;
	screenshot: () => Promise<Buffer>;
};

const screen = () => {
	const viewport = visualViewport;
	const box = document.querySelector('#guess')?.getBoundingClientRect();
	const map = document.querySelector('.map')?.getBoundingClientRect();
	if (!viewport || !box || !map) return null;
	return {
		visible: Math.round(viewport.height),
		textBox: Math.round(box.top - viewport.offsetTop),
		scrolled: Math.round(scrollY + viewport.offsetTop),
		mapTop: Math.round(map.top - viewport.offsetTop),
		mapBottom: Math.round(map.bottom - viewport.offsetTop)
	};
};

const mapStill = () => {
	const element = document.querySelector<HTMLElement & { map?: Map }>('.map');
	return Boolean(element?.map) && element?.ariaBusy === 'false' && !element.map?.isMoving();
};

type Lines = { features: { geometry: { coordinates: [number, number][][] } }[] };

const namedStreet = () => {
	const element = document.querySelector<HTMLElement & { map: Map }>('.map');
	const named: Lines | undefined = element?.map.getSource<GeoJSONSource>('named')?.serialize().data;
	if (!element || !named || named.features.length === 0) return null;
	const frame = element.getBoundingClientRect();
	const points = named.features
		.flatMap(({ geometry }) => geometry.coordinates.flat())
		.map((point) => element.map.project(point));
	const across = points.map(({ x }) => x + frame.left);
	const down = points.map(({ y }) => y + frame.top - (visualViewport?.offsetTop ?? 0));
	return {
		left: Math.round(Math.min(...across)),
		right: Math.round(Math.max(...across)),
		top: Math.round(Math.min(...down)),
		bottom: Math.round(Math.max(...down)),
		width: innerWidth
	};
};

const score = () => document.querySelector('output')?.textContent?.trim();

export const until = async <T>(what: string, ask: () => Promise<T>, seconds = 60) => {
	const end = Date.now() + seconds * 1000;
	for (;;) {
		const answer = await ask();
		if (answer) return answer;
		if (Date.now() > end) throw new Error(`Waited ${seconds} seconds for this: ${what}`);
		await wait(500);
	}
};

const settled = async (phone: Phone) => {
	await until('the map stops moving', () => phone.run(mapStill), 90);
	await wait(1000);
	await until('the map stays still', () => phone.run(mapStill), 90);
	return until('the page is measured', () => phone.run(screen));
};

const warnOrFail = ({ about, known }: Phone, found: string[]) => {
	const { expected, fresh } = sorted(found, known);
	if (expected.length > 0) console.log(`::warning::${about}, known: ${expected.join('; ')}`);
	if (fresh.length > 0) throw new Error(fresh.join('; '));
};

export const nameAStreet = async (phone: Phone) => {
	mkdirSync('phones/results', { recursive: true });
	const picture = async (name: string) => {
		console.log(new Date().toISOString(), name);
		writeFileSync(`phones/results/${phone.name}-${name}.png`, await phone.screenshot());
	};
	try {
		const before = await settled(phone);
		const unnamed = await phone.run(score);
		await picture('1-loaded');
		await phone.tapTextBox();
		await until('the keyboard opens', phone.keyboardShown);
		await until('the visible area shrinks', async () => {
			const now = await phone.run(screen);
			return now !== null && now.visible < before.visible - 150;
		});
		const typing = await settled(phone);
		await picture('2-keyboard-open');
		await phone.type('dizengoff');
		await until('the score changes', async () => (await phone.run(score)) !== unnamed);
		const named = await settled(phone);
		const street = await until('the named street is on the map', () => phone.run(namedStreet));
		await picture('3-street-named');
		if (!(await phone.keyboardShown())) throw new Error('The keyboard closed after the guess');
		const found = faults(before, typing, named, street);
		const result = {
			about: phone.about,
			score: await phone.run(score),
			mapInView: {
				before: mapInView(before),
				typing: mapInView(typing),
				named: mapInView(named)
			},
			faults: found,
			before,
			typing,
			named,
			street
		};
		const report = JSON.stringify(result, null, '\t');
		console.log(report);
		writeFileSync(`phones/results/${phone.name}.json`, report);
		if (process.env.GITHUB_STEP_SUMMARY)
			appendFileSync(process.env.GITHUB_STEP_SUMMARY, `\`\`\`json\n${report}\n\`\`\`\n`);
		warnOrFail(phone, found);
	} catch (error) {
		await picture('failed').catch(console.error);
		throw error;
	}
};
