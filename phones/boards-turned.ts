import { setTimeout as wait } from 'node:timers/promises';
import { en, he } from '../src/lib/boards-strings.ts';
import type { BoardsSite } from './boards-site.ts';
import { aboveFormBar, type Panel, refusalFaults, typingFaults } from './boards-verdict.ts';
import { panelNow, playBoards } from './boards.ts';
import {
	closeWindow,
	look,
	type Look,
	lookFaults,
	onItsSide,
	switchLanguage,
	type Turn
} from './landscape.ts';
import { pictures, until, type Phone } from './phone.ts';

type Visitor = { phone: Phone; site: BoardsSite; words: typeof he; lang: string };

const followMyBoards = () => {
	location.hash = '#board';
};

const followInvitation = () => {
	location.hash = `#board=1${'A'.repeat(22)}`;
};

const openFirstBoard = () => document.querySelector<HTMLElement>('dialog[open] li button')?.click();

const askToDelete = () =>
	document.querySelector<HTMLElement>('dialog[open] > div:last-child > .link')?.click();

export const pressPrimary = () =>
	document.querySelector<HTMLElement>('dialog[open] .primary')?.click();

const pressLast = () =>
	document.querySelector<HTMLElement>('dialog[open] > button:last-of-type')?.click();

const refresh = () =>
	document.querySelector<HTMLElement>('dialog[open] .actions button:last-child')?.click();

const sendInVain = () => {
	Object.defineProperty(navigator, 'share', {
		configurable: true,
		value: () => Promise.reject(new Error('blocked'))
	});
	document.querySelector<HTMLElement>('dialog[open] .actions button')?.click();
};

export const sendAsDana = () => {
	const box = document.querySelector<HTMLInputElement>('#nickname');
	if (!box) return;
	box.value = 'dana';
	box.dispatchEvent(new Event('input', { bubbles: true }));
	box.form?.requestSubmit();
};

const toFirstRows = () => document.querySelector('dialog[open]')?.scrollTo(0, 0);

const toEnd = () => document.querySelector('dialog[open]')?.scrollTo(0, 99_999);

const toOwnRow = () =>
	document
		.querySelector('dialog[open] li:has([role="rowheader"] b)')
		?.scrollIntoView({ block: 'end' });

const wordsOfLine = () => {
	const line = document.querySelector('#nickname-line');
	if (!line) throw new Error('There is no line under the nickname box');
	const range = document.createRange();
	range.selectNodeContents(line);
	const [words, box] = [range, line].map((part) => part.getBoundingClientRect());
	return {
		above: Math.round((words?.top ?? NaN) - (box?.top ?? NaN)),
		under: Math.round((box?.bottom ?? NaN) - (words?.bottom ?? NaN))
	};
};

const showing = (phone: Phone, what: string, ready: (now: Panel) => boolean) =>
	until(what, async () => {
		const now = await phone.run(panelNow);
		return now && ready(now) ? now : null;
	});

const openMyBoards = async ({ phone, words }: Visitor) => {
	await phone.run(followMyBoards);
	await showing(phone, 'my boards on its side', ({ text }) => text.includes(words.invited));
};

const openBoard = async ({ phone }: Visitor) => {
	await phone.run(openFirstBoard);
	await showing(phone, 'the board of 50 on its side', ({ rows }) => rows === 51);
};

const alone = () => ({
	boards: true,
	members: [
		{
			nickname: 'Alexandra Montefiore',
			own: true,
			day: new Date().toISOString().slice(0, 10),
			score: [0, 0, 0, 0]
		}
	]
});

export const startBoard = (phone: Pick<Phone, 'run'>, words: typeof he) =>
	until('the new board is ready', async () => {
		const now = await phone.run(panelNow);
		if (now?.title === words.titles.ready) return true;
		if (now?.title === words.titles.start) await phone.run(sendAsDana);
		else {
			console.log(`The new board did not start, the window says "${now?.text}"`);
			await phone.run(pressPrimary);
		}
		return false;
	});

const newBoard = async ({ phone, site, words }: Visitor) => {
	await phone.run(pressPrimary);
	await showing(phone, 'the form of a new board', ({ title }) => title === words.titles.start);
	const form = await look(phone, 'board-start');
	site.instead.says = (action) =>
		action === 'start' ? { boards: true, board: 'A'.repeat(22) } : undefined;
	await startBoard(phone, words);
	site.instead.says = undefined;
	return [form, await look(phone, 'board-ready')];
};

const messages = async (visitor: Visitor) => {
	const { phone, site, words } = visitor;
	await openMyBoards(visitor);
	const looks = [await look(phone, 'board-list')];
	await phone.run(askToDelete);
	await showing(phone, 'the question', ({ title }) => title === words.erase.title);
	looks.push(await look(phone, 'board-question'));
	await phone.run(pressLast);
	await showing(phone, 'my boards again', ({ text }) => text.includes(words.invited));
	looks.push(...(await newBoard(visitor)));
	await openMyBoards(visitor);
	site.instead.says = () => ({});
	await phone.run(openFirstBoard);
	await showing(phone, 'the error', ({ text }) => text.includes(words.lines.unreachable));
	looks.push(await look(phone, 'board-error'));
	site.instead.says = undefined;
	await phone.run(pressPrimary);
	await showing(phone, 'the board after the error', ({ rows }) => rows === 51);
	return looks;
};

const boards = async ({ phone, site, words }: Visitor) => {
	const looks = [await look(phone, 'board', toFirstRows)];
	await phone.run(sendInVain);
	await showing(phone, 'the longest line', ({ text }) => text.includes(words.blocked));
	looks.push(
		await look(phone, 'board-blocked', toFirstRows),
		await look(phone, 'board-own-row', toOwnRow),
		await look(phone, 'board-end', toEnd)
	);
	site.instead.says = alone;
	await phone.run(refresh);
	await showing(phone, 'the board of one', ({ rows }) => rows === 2);
	looks.push(await look(phone, 'board-alone', toFirstRows));
	return looks;
};

const typed = async ({ phone, lang }: Visitor, name: string, ready: (now: Panel) => boolean) => {
	await showing(phone, name, ready);
	await wait(1000);
	const panel = await showing(phone, name, ready);
	if (!phone.formBar) throw new Error('This phone cannot tell where its form bar is');
	const seen = aboveFormBar(panel, await phone.formBar(), await phone.run(wordsOfLine));
	await pictures(phone, 'landscape')(`${name}-${lang}`);
	return {
		look: {
			name,
			lang,
			...panel,
			text: panel.text.length,
			formBar: seen.visible,
			words: seen.line,
			ended: Date.now()
		},
		faults: [...typingFaults(seen, 'on its side'), ...refusalFaults(seen)].map(
			(fault) => `${name} (${lang}): ${fault}`
		)
	};
};

const typing = async (visitor: Visitor) => {
	const { phone, site, words } = visitor;
	const refuse = (refused: 'taken' | 'nickname') => {
		site.instead.says = (action) =>
			action === 'look'
				? { boards: true, members: 49 }
				: { boards: false, refused: action === 'join' ? refused : 'gone' };
	};
	refuse('taken');
	await phone.run(followInvitation);
	const before = await showing(phone, 'the invitation', ({ field }) => field !== null);
	const invitation = await look(phone, 'board-invitation');
	await phone.tapTextBox();
	await until('the keyboard opens on its side', phone.keyboardShown);
	const open = await typed(
		visitor,
		'board-keyboard',
		({ visible }) => visible < before.visible - 100
	);
	await phone.run(sendAsDana);
	const taken = await typed(visitor, 'board-taken', ({ text }) => text.includes(words.lines.taken));
	refuse('nickname');
	await phone.run(sendAsDana);
	const rules = await typed(visitor, 'board-rules', ({ text }) =>
		text.includes(words.lines.nickname)
	);
	site.instead.says = undefined;
	return { looks: [invitation], forms: [open, taken, rules] };
};

const inOneLanguage = async (visitor: Visitor) => {
	const looks: Look[] = [...(await messages(visitor)), ...(await boards(visitor))];
	const { looks: more, forms } = await typing(visitor);
	looks.push(...more);
	return {
		looks: [...looks, ...forms.map(({ look: form }) => form)],
		faults: [...looks.flatMap((seen) => lookFaults(seen)), ...forms.flatMap(({ faults }) => faults)]
	};
};

const closeAndSwitch = async (phone: Phone) => {
	await phone.run(closeWindow);
	await until('the keyboard closes', async () => !(await phone.keyboardShown()));
	await phone.run(switchLanguage);
};

const boardsOnTheirSide = (phone: Phone, site: BoardsSite, turn: Turn) =>
	onItsSide(phone, turn, 'landscape-board', async () => {
		try {
			const inHebrew = await inOneLanguage({ phone, site, words: he, lang: 'he' });
			await closeAndSwitch(phone);
			const inEnglish = await inOneLanguage({ phone, site, words: en, lang: 'en' });
			await closeAndSwitch(phone);
			const visitor = { phone, site, words: he, lang: 'he' };
			await openMyBoards(visitor);
			await openBoard(visitor);
			return {
				looks: [...inHebrew.looks, ...inEnglish.looks],
				faults: [...inHebrew.faults, ...inEnglish.faults]
			};
		} finally {
			site.instead.says = undefined;
		}
	});

export const playAndTurnBoards = (phone: Phone, site: BoardsSite, turn: Turn) =>
	playBoards(phone, site, () => boardsOnTheirSide(phone, site, turn));
