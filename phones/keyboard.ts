import { mkdirSync, writeFileSync } from 'node:fs';
import type { GeoJSONSource, Map } from 'maplibre-gl';
import { en, he } from '../src/lib/strings.ts';
import { dizengoff, locate } from './location.ts';
import {
	keep,
	pictures,
	publish,
	screen,
	settled,
	textInBox,
	until,
	type Phone,
	type Picture
} from './phone.ts';
import { share } from './share.ts';
import { faults, mapInView, wrongGuessFaults } from './verdict.ts';

const languages = {
	en: { street: 'dizengoff', wrong: 'qq', missed: en.missed },
	he: { street: 'דיזנגוף', wrong: 'קק', missed: he.missed }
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

export const forgetAndChooseHebrew = () => {
	document.querySelector<HTMLElement>('#guess')?.blur();
	localStorage.clear();
	localStorage.setItem('language', 'he');
	document.documentElement.dataset.old = '';
	return location.origin;
};

const forget = () => {
	document.querySelector<HTMLElement>('#guess')?.blur();
	localStorage.clear();
	document.documentElement.dataset.old = '';
	return location.origin;
};

const inEnglishAgain = () =>
	document.documentElement.lang === 'en' &&
	!('old' in document.documentElement.dataset) &&
	document.querySelector('.map') !== null;

const inHebrew = () =>
	document.documentElement.lang === 'he' && document.querySelector('.map') !== null;

const languageNow = () => ({
	saved: localStorage.getItem('language'),
	shown: document.documentElement.lang,
	openedAgain: !('old' in document.documentElement.dataset)
});

export const openInHebrew = async (phone: Phone) => {
	await phone.open();
	try {
		await until('the page is in Hebrew', () => phone.run(inHebrew));
	} catch (error) {
		const found = JSON.stringify(await phone.run(languageNow).catch(String));
		writeFileSync(`phones/results/${phone.name}-language.json`, found);
		throw new Error(`The page did not open in Hebrew: ${found}`, { cause: error });
	}
};

export const score = () => document.querySelector('output')?.textContent?.trim();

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

const guessWrong = async (phone: Phone, picture: Picture, wrong: string, type: Phone['type']) => {
	const unnamed = await phone.run(score);
	await type(wrong);
	await until('the wrong guess is answered', () => phone.run(wrongGuess));
	const missed = await settled(phone);
	const miss = await until('the wrong guess is still answered', () => phone.run(wrongGuess));
	await picture('3-wrong-guess');
	if (!(await phone.keyboardShown())) throw new Error('The keyboard closed at the wrong guess');
	if ((await phone.run(score)) !== unnamed) throw new Error('The wrong guess changed the score');
	return { missed, miss };
};

const nameStreet = async (phone: Phone, picture: Picture, name: string, type: Phone['type']) => {
	const unnamed = await phone.run(score);
	await type(name);
	await until('the score changes', async () => (await phone.run(score)) !== unnamed);
	const named = await settled(phone);
	const street = await until('the named street is on the map', () => phone.run(namedStreet));
	await picture('4-street-named');
	if (!(await phone.keyboardShown())) throw new Error('The keyboard closed after the guess');
	return { named, street };
};

const play = async (
	phone: Phone,
	language: keyof typeof languages,
	type = phone.type,
	part: string = language
) => {
	const words = languages[language];
	const picture = pictures(phone, part);
	try {
		const { before, typing } = await openKeyboard(phone, picture);
		const { missed, miss } = await guessWrong(phone, picture, words.wrong, type);
		const { named, street } = await nameStreet(phone, picture, words.street, type);
		const found = [
			...wrongGuessFaults(typing, missed, miss, words.missed),
			...faults(typing, named, street)
		];
		return publish(phone, part, {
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
		});
	} catch (error) {
		await picture('failed').catch(console.error);
		const left = await phone.run(textInBox).catch(String);
		throw new Error(`Failed in ${part} with "${left}" in the text box`, { cause: error });
	}
};

const startInHebrew = async (phone: Phone) => {
	await keep(phone, forgetAndChooseHebrew);
	await until('the keyboard closes', async () => !(await phone.keyboardShown()));
	await openInHebrew(phone);
};

export const playInBothLanguages = async (phone: Phone) => {
	mkdirSync('phones/results', { recursive: true });
	phone.placeAt(dizengoff);
	const found = await play(phone, 'en');
	await startInHebrew(phone);
	found.push(...(await play(phone, 'he')), ...(await locate(phone)), ...(await share(phone)));
	if (found.length > 0) throw new Error(found.join('; '));
};

export const playOnKeys = async (phone: Phone) => {
	if (!phone.tapKeys) throw new Error('This phone cannot tap the keys of its keyboard');
	await keep(phone, forget);
	await until('the keyboard closes', async () => !(await phone.keyboardShown()));
	await phone.open();
	await until('the page is in English', () => phone.run(inEnglishAgain));
	const found = await play(phone, 'en', phone.tapKeys, 'en-keys');
	await startInHebrew(phone);
	found.push(...(await play(phone, 'he', phone.tapKeys, 'he-keys')));
	if (found.length > 0) throw new Error(found.join('; '));
};
