import { mkdirSync } from 'node:fs';
import { setTimeout as wait } from 'node:timers/promises';
import { he as words } from '../src/lib/boards-strings.ts';
import { he } from '../src/lib/strings.ts';
import type { BoardsSite } from './boards-site.ts';
import {
	headingFaults,
	keptFaults,
	type Panel,
	refusalFaults,
	typingFaults
} from './boards-verdict.ts';
import { forgetAndChooseHebrew, openInHebrew, score } from './keyboard.ts';
import { leaveTextBox } from './location.ts';
import { keep, pictures, publish, settled, until, type Phone, type Picture } from './phone.ts';
import { tellTaps, withTapsWatched } from './taps.ts';

type Player = { phone: Phone; site: BoardsSite; picture: Picture };

const nickname = 'שירה';

const slowAnswer = 5000;

export const panelNow = (): Panel | null => {
	const viewport = visualViewport;
	const dialog = document.querySelector('dialog[open]');
	if (!viewport || !dialog) return null;
	const above = viewport.pageTop - scrollY;
	const sides = (element: Element) => {
		const { left, right, top, bottom } = element.getBoundingClientRect();
		return {
			left: Math.round(left),
			right: Math.round(right),
			top: Math.round(top - above),
			bottom: Math.round(bottom - above)
		};
	};
	const part = (selector: string) => {
		const element = dialog.querySelector(selector);
		return element && sides(element);
	};
	return {
		title: dialog.querySelector('h2')?.textContent?.trim() ?? '',
		text: dialog.textContent ?? '',
		focus: document.activeElement?.id ?? '',
		visible: Math.round(viewport.height),
		width: innerWidth,
		pageScrolled: Math.round(scrollY),
		scrolled: Math.round(dialog.scrollTop),
		below: Math.round(dialog.scrollHeight - dialog.clientHeight - dialog.scrollTop),
		rows: dialog.querySelectorAll('[role="row"]').length,
		panel: sides(dialog),
		field: part('#nickname'),
		line: part('#nickname-line'),
		submit: part('button[type="submit"]'),
		top: part('.sets-top'),
		columns: part('[role="table"] > [role="row"]')
	};
};

const boardsKeys = () =>
	Object.keys(localStorage)
		.filter((key) => key.startsWith('boards'))
		.join();

const figures = (now: Panel) => ({ ...now, text: now.text.length });

const showing = (phone: Pick<Phone, 'run'>, what: string, ready: (now: Panel) => boolean) =>
	until(what, async () => {
		const now = await phone.run(panelNow);
		return now && ready(now) ? now : null;
	});

const still = async (phone: Phone, what: string, ready: (now: Panel) => boolean) => {
	await showing(phone, what, ready);
	await wait(1000);
	return showing(phone, what, ready);
};

const openKeyboard = async (phone: Phone) => {
	const before = await showing(phone, 'the nickname box is shown', ({ field }) => field !== null);
	await phone.tapTextBox();
	await until('the keyboard opens', phone.keyboardShown);
	return still(phone, 'the visible area shrinks', ({ visible }) => visible < before.visible - 150);
};

const startAndLeave = async ({ phone, picture }: Player) => {
	await phone.tapButton(he.friends_board);
	await still(phone, 'the empty list', ({ text }) => text.includes(words.lines.list));
	await picture('01-no-boards');
	await phone.tapButton(words.start);
	await showing(phone, 'the form of a new board', ({ title }) => title === words.titles.start);
	const typing = await openKeyboard(phone);
	await picture('02-start-keyboard');
	await phone.type(nickname);
	await still(phone, 'the new board is ready', ({ title }) => title === words.titles.ready);
	await picture('03-ready');
	await phone.tapButton(words.toBoard);
	await still(phone, 'the new board has one member', ({ rows }) => rows === 2);
	await picture('04-alone');
	await phone.tapButton(words.leave.open);
	await still(phone, 'the question before leaving', ({ title }) => title === words.leave.title);
	await picture('05-leave');
	await phone.tapButton(words.leave.yes);
	await showing(phone, 'the board is left', ({ text }) => text.includes(words.leave.done));
	return { typing, faults: typingFaults(typing, 'when starting') };
};

const isJoin = ({ title }: Panel) => title === words.titles.join;

const readWhatIsKept = async ({ phone, picture }: Player, link: string) => {
	await phone.open(link);
	const before = await still(phone, 'the invitation', isJoin);
	await picture('06-invitation');
	await phone.tapButton(words.keep);
	await showing(phone, 'the privacy text', ({ text }) => text.includes(words.kept[1] ?? ''));
	let swipes = 0;
	await until('the end of the privacy text', async () => {
		await phone.swipeUp();
		swipes += 1;
		const now = await phone.run(panelNow);
		return swipes > 9 || (now && now.below <= 1);
	});
	const end = await still(phone, 'the end of the privacy text stays', isJoin);
	await picture('07-privacy-end');
	return { end, faults: keptFaults(before, end) };
};

const isBoardOf50 = ({ rows }: Panel) => rows === 51;

export const loadingStrip = async (phone: Pick<Phone, 'run'>) => {
	const now = await showing(
		phone,
		'the loading strip, or the board of 50 after it',
		(shown) => shown.title === words.opening || isBoardOf50(shown)
	);
	if (!isBoardOf50(now)) return now;
	console.log('The loading strip was missed: the board of 50 is already open');
	return null;
};

const join = async ({ phone, site, picture }: Player, link: string) => {
	await phone.open(link);
	await showing(phone, 'the invitation again', (now) => isJoin(now) && now.scrolled === 0);
	const typing = await openKeyboard(phone);
	await picture('08-join-keyboard');
	await phone.run(emptyNickname);
	await phone.type('dana');
	const taken = await still(phone, 'the nickname is taken', ({ text }) =>
		text.includes(words.lines.taken)
	);
	await picture('09-taken');
	await phone.run(emptyNickname);
	site.pause.milliseconds = slowAnswer;
	await phone.type(nickname);
	const loading = await loadingStrip(phone);
	if (loading) await picture('10-loading');
	const board = await showing(phone, 'the board of 50', isBoardOf50);
	site.pause.milliseconds = 0;
	await picture('11-board');
	await phone.swipeUp();
	const scrolled = await still(phone, 'the board stays open', isBoardOf50);
	await picture('12-board-scrolled');
	return {
		typing,
		taken,
		loading,
		board,
		scrolled,
		faults: [
			...typingFaults(typing, 'when joining'),
			...typingFaults(taken, 'after a taken nickname'),
			...refusalFaults(taken),
			...headingFaults(scrolled)
		]
	};
};

const emptyNickname = () => {
	const box = document.querySelector<HTMLInputElement>('#nickname');
	if (!box) return;
	box.value = '';
	box.dispatchEvent(new Event('input', { bubbles: true }));
};

const sendScore = async ({ phone, site, picture }: Player) => {
	await phone.tapButton(words.close);
	await until('the board closes', async () => !(await phone.run(panelNow)));
	site.scoresAreOld();
	const unnamed = await phone.run(score);
	await phone.tapTextBox();
	await until('the keyboard opens', phone.keyboardShown);
	await phone.type('דיזנגוף');
	await until('the score changes', async () => (await phone.run(score)) !== unnamed);
	await phone.run(leaveTextBox);
	await until('the keyboard closes', async () => !(await phone.keyboardShown()));
	await settled(phone);
	const before = site.streetsOf(nickname);
	await phone.leaveApp(() =>
		until('the score arrives after the player leaves the browser', () =>
			Promise.resolve(site.streetsOf(nickname).includes(1))
		)
	);
	await settled(phone);
	await picture('13-back-in-the-game');
	return { before, after: site.streetsOf(nickname) };
};

const deleteMyData = async ({ phone, site, picture }: Player) => {
	await phone.tapButton(he.friends_board);
	await still(phone, 'my boards', ({ title }) => title === words.titles.list);
	await picture('14-my-boards');
	await phone.tapButton(words.erase.open);
	await still(phone, 'the question before deleting', ({ title }) => title === words.erase.title);
	await picture('15-delete');
	await phone.tapButton(words.erase.yes);
	await still(phone, 'the data is deleted', ({ text }) => text.includes(words.erase.done));
	await picture('16-deleted');
	const kept = await phone.run(boardsKeys);
	return [
		...(kept === '' ? [] : [`after deleting, the browser still keeps ${kept}`]),
		...(site.streetsOf(nickname).length === 0 ? [] : ['the database still holds the nickname'])
	];
};

const openGame = async ({ phone, site }: Player) => {
	await phone.open();
	if (!site.asked.includes('/')) throw new Error('The phone did not open the game of this test');
	await keep(phone, forgetAndChooseHebrew);
	await openInHebrew(phone);
	await settled(phone);
};

export const playBoards = async (
	phone: Phone,
	site: BoardsSite,
	lookAtBoard = (): Promise<string[]> => Promise.resolve([])
) => {
	mkdirSync('phones/results', { recursive: true });
	const picture = pictures(phone, 'boards');
	const player = { phone: withTapsWatched(phone), site, picture };
	try {
		await openGame(player);
		const link = await site.boardOf49();
		const started = await startAndLeave(player);
		const kept = await readWhatIsKept(player, link);
		const joined = await join(player, link);
		const turned = await lookAtBoard();
		const sent = await sendScore(player);
		const deleted = await deleteMyData(player);
		const found = publish(phone, 'boards', {
			about: phone.about,
			faults: [...started.faults, ...kept.faults, ...joined.faults, ...turned, ...deleted],
			startTyping: figures(started.typing),
			privacyEnd: figures(kept.end),
			joinTyping: figures(joined.typing),
			taken: figures(joined.taken),
			loading: joined.loading && figures(joined.loading),
			board: figures(joined.board),
			boardScrolled: figures(joined.scrolled),
			streetsSent: sent
		});
		if (found.length > 0) throw new Error(found.join('; '));
	} catch (error) {
		await picture('failed').catch(console.error);
		await tellTaps(phone, 'boards');
		throw error;
	}
};
