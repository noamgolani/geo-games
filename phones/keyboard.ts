import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { setTimeout as wait } from 'node:timers/promises';
import type { GeoJSONSource, Map } from 'maplibre-gl';
import { en, he } from '../src/lib/strings.ts';
import { faults, mapInView, wrongGuessFaults } from './verdict.ts';

const languages = {
	en: { street: 'dizengoff', wrong: 'qq', missed: en.missed },
	he: { street: 'דיזנגוף', wrong: 'קק', missed: he.missed }
};

export type Phone = {
	name: string;
	about: string;
	run: <T>(script: () => T) => Promise<T>;
	openInHebrew: () => Promise<void>;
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
		textBoxEnd: Math.round(box.bottom - viewport.offsetTop),
		scrolled: Math.round(scrollY + viewport.offsetTop),
		mapTop: Math.round(map.top - viewport.offsetTop),
		mapBottom: Math.round(map.bottom - viewport.offsetTop)
	};
};

const mapStill = () => {
	const element = document.querySelector<HTMLElement & { map?: Map }>('.map');
	return Boolean(element?.map) && element?.ariaBusy === 'false' && !element.map?.isMoving();
};

type Lines = {
	features: {
		geometry:
			| { type: 'MultiLineString'; coordinates: [number, number][][] }
			| { type: 'LineString' | 'Point' };
	}[];
};

export const namedStreet = () => {
	const element = document.querySelector<HTMLElement & { map: Map }>('.map');
	const named: Lines | undefined = element?.map.getSource<GeoJSONSource>('named')?.serialize().data;
	if (!element || !named || named.features.length === 0) return null;
	const frame = element.getBoundingClientRect();
	const points = named.features
		.flatMap(({ geometry }) =>
			geometry.type === 'MultiLineString' ? geometry.coordinates.flat() : []
		)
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

export const wrongGuess = () => {
	const message = document.querySelector<HTMLElement>('form.missed .strip p');
	const score = document.querySelector('.strip .share');
	if (!message || !score) return null;
	const panned = visualViewport?.offsetTop ?? 0;
	const [messageBox, scoreBox, ...figures] = [message, score, ...score.children].map((element) => {
		const { left, right, top, bottom } = element.getBoundingClientRect();
		return {
			left: Math.round(left),
			right: Math.round(right),
			top: Math.round(top - panned),
			bottom: Math.round(bottom - panned)
		};
	});
	if (!messageBox || !scoreBox) return null;
	return {
		message: message.innerText.trim(),
		messageBox,
		score: scoreBox,
		figures,
		width: innerWidth
	};
};

const forgetAndChooseHebrew = () => {
	document.querySelector<HTMLElement>('#guess')?.blur();
	localStorage.clear();
	localStorage.setItem('language', 'he');
};

const inHebrew = () =>
	document.documentElement.lang === 'he' && document.querySelector('.map') !== null;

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

type Picture = (what: string) => Promise<void>;

const openKeyboard = async (phone: Phone, picture: Picture) => {
	const before = await settled(phone);
	await picture('1-loaded');
	await phone.tapTextBox();
	await until('the keyboard opens', phone.keyboardShown);
	await until('the visible area shrinks', async () => {
		const now = await phone.run(screen);
		return now !== null && now.visible < before.visible - 150;
	});
	const typing = await settled(phone);
	await picture('2-keyboard-open');
	return { before, typing };
};

const guessWrong = async (phone: Phone, picture: Picture, wrong: string) => {
	const unnamed = await phone.run(score);
	await phone.type(wrong);
	await until('the wrong guess is answered', () => phone.run(wrongGuess));
	const missed = await settled(phone);
	const miss = await until('the wrong guess is still answered', () => phone.run(wrongGuess));
	await picture('3-wrong-guess');
	if (!(await phone.keyboardShown())) throw new Error('The keyboard closed at the wrong guess');
	if ((await phone.run(score)) !== unnamed) throw new Error('The wrong guess changed the score');
	return { missed, miss };
};

const nameStreet = async (phone: Phone, picture: Picture, name: string) => {
	const unnamed = await phone.run(score);
	await phone.type(name);
	await until('the score changes', async () => (await phone.run(score)) !== unnamed);
	const named = await settled(phone);
	const street = await until('the named street is on the map', () => phone.run(namedStreet));
	await picture('4-street-named');
	if (!(await phone.keyboardShown())) throw new Error('The keyboard closed after the guess');
	return { named, street };
};

const play = async (phone: Phone, language: keyof typeof languages) => {
	const words = languages[language];
	const picture = async (what: string) => {
		console.log(new Date().toISOString(), language, what);
		writeFileSync(`phones/results/${phone.name}-${language}-${what}.png`, await phone.screenshot());
	};
	try {
		const { before, typing } = await openKeyboard(phone, picture);
		const { missed, miss } = await guessWrong(phone, picture, words.wrong);
		const { named, street } = await nameStreet(phone, picture, words.street);
		const found = [
			...wrongGuessFaults(typing, missed, miss, words.missed),
			...faults(typing, named, street)
		];
		const result = {
			about: phone.about,
			language,
			score: await phone.run(score),
			mapInView: {
				before: mapInView(before),
				typing: mapInView(typing),
				named: mapInView(named)
			},
			faults: found,
			before,
			typing,
			missed,
			miss,
			named,
			street
		};
		const report = JSON.stringify(result, null, '\t');
		console.log(report);
		writeFileSync(`phones/results/${phone.name}-${language}.json`, report);
		if (process.env.GITHUB_STEP_SUMMARY)
			appendFileSync(process.env.GITHUB_STEP_SUMMARY, `\`\`\`json\n${report}\n\`\`\`\n`);
		return found.map((fault) => `${language}: ${fault}`);
	} catch (error) {
		await picture('failed').catch(console.error);
		throw error;
	}
};

export const playInBothLanguages = async (phone: Phone) => {
	mkdirSync('phones/results', { recursive: true });
	const found = await play(phone, 'en');
	await phone.run(forgetAndChooseHebrew);
	await until('the keyboard closes', async () => !(await phone.keyboardShown()));
	await phone.openInHebrew();
	await until('the page is in Hebrew', () => phone.run(inHebrew));
	found.push(...(await play(phone, 'he')));
	if (found.length > 0) throw new Error(found.join('; '));
};
