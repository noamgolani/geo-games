import { setTimeout as wait } from 'node:timers/promises';
import { keep, pictures, publish, settled, until, type Phone } from './phone.ts';
import { nameAnotherStreet } from './share.ts';

const measure = () => {
	const [left = 0, right = 0, bottom = 0] = ['left', 'right', 'bottom'].map((side) => {
		const probe = document.createElement('div');
		probe.style.width = `env(safe-area-inset-${side})`;
		document.body.append(probe);
		const { width } = probe.getBoundingClientRect();
		probe.remove();
		return width;
	});
	const dialog = document.querySelector('dialog[open]');
	const parts = dialog
		? dialog.querySelectorAll(
				'h2, img, p, a, li bdi, .move, [role="cell"], button:not(.link, li button)'
			)
		: document.querySelectorAll('h1, .mode, #guess, .figure, .unit, footer button, footer small');
	const content = [...parts]
		.map((element) => element.getBoundingClientRect())
		.filter(({ width }) => width > 0);
	const title = document.createRange();
	title.selectNodeContents(document.querySelector('h1') ?? document.body);
	const shown = dialog ?? document.documentElement;
	const below = shown.scrollHeight - shown.clientHeight - shown.scrollTop;
	return {
		lang: document.documentElement.lang,
		width: innerWidth,
		height: innerHeight,
		titleLines: new Set([...title.getClientRects()].map(({ top }) => Math.round(top))).size,
		safe: { left, right, bottom },
		content: {
			left: Math.round(Math.min(...content.map((box) => box.left))),
			right: Math.round(innerWidth - Math.max(...content.map((box) => box.right))),
			top: Math.round(Math.min(...content.map((box) => box.top)) + shown.scrollTop),
			bottom: Math.round(innerHeight - Math.max(...content.map((box) => box.bottom)) + below)
		},
		scrolls: shown.scrollHeight - shown.clientHeight
	};
};

const measureWords = () => {
	const cut = [
		...document.querySelectorAll<HTMLElement>('dialog[open], dialog[open] :is(h2, p, button)')
	]
		.filter(({ clientWidth, scrollWidth }) => clientWidth > 0 && scrollWidth > clientWidth + 1)
		.map(({ innerText }) => innerText.trim().slice(0, 40));
	const wrapped = [...document.querySelectorAll('dialog[open] button:not(li button)')].flatMap(
		(button) =>
			[...button.childNodes]
				.filter(({ nodeType, textContent }) => nodeType === 3 && textContent?.trim())
				.filter((text) => {
					const range = document.createRange();
					range.selectNodeContents(text);
					return new Set([...range.getClientRects()].map(({ top }) => Math.round(top))).size > 1;
				})
				.map(({ textContent }) => textContent?.trim() ?? '')
	);
	const broken = [...document.querySelectorAll('[role="rowheader"] bdi')].flatMap((name) => {
		const text = name.firstChild;
		return [...(text?.textContent ?? '').matchAll(/\S+/gu)]
			.filter(({ 0: word, index }) => {
				const range = document.createRange();
				range.setStart(text ?? name, index);
				range.setEnd(text ?? name, index + word.length);
				return new Set([...range.getClientRects()].map(({ top }) => Math.round(top))).size > 1;
			})
			.map(([word]) => word);
	});
	const headings = document.querySelector('[role="table"] > [role="row"]')?.getBoundingClientRect();
	const rows = [...document.querySelectorAll('[role="rowheader"]')].filter((row) => {
		const { top, bottom: end } = row.getBoundingClientRect();
		return top >= (headings?.bottom ?? 0) - 1 && end <= innerHeight;
	}).length;
	return { cut, wrapped, broken, rows };
};

export type Look = ReturnType<typeof measure> &
	ReturnType<typeof measureWords> & { name: string; ended: number };

export const lookFaults = ({
	name,
	lang,
	titleLines,
	safe,
	content,
	cut,
	wrapped,
	broken,
	rows
}: Look) => {
	if (safe.left + safe.right === 0) return ['the phone reports no safe area at its sides'];
	return [
		...(['left', 'right', 'bottom'] as const)
			.filter((side) => content[side] < Math.floor(safe[side]))
			.map(
				(side) =>
					`${name} (${lang}) has content ${content[side]} px from the ${side} edge, inside the ${safe[side]} px the phone keeps for itself`
			),
		...(name === 'page' && lang === 'he' && titleLines > 1
			? [`the title of the page takes ${titleLines} lines`]
			: []),
		...(content.top < 0 ? [`${name} (${lang}) starts ${-content.top} px above the screen`] : []),
		...cut.map((text) => `${name} (${lang}) cuts off "${text}"`),
		...(name.startsWith('board')
			? wrapped.map((label) => `${name} (${lang}) has the button "${label}" on two lines`)
			: []),
		...broken.map((word) => `${name} (${lang}) breaks the nickname ${word} inside a word`),
		...(['board', 'board-blocked'].includes(name) && rows < 2
			? [`${name} (${lang}) shows the text of ${rows} rows`]
			: [])
	];
};

export const switchLanguage = () => {
	document.querySelector<HTMLElement>('.title .link')?.click();
};

export const look = async (phone: Phone, name: string, place = () => {}): Promise<Look> => {
	await phone.run(place);
	await wait(1000);
	const found = { ...(await phone.run(measure)), ...(await phone.run(measureWords)) };
	await pictures(phone, 'landscape')(`${name}-${found.lang}`);
	return { name, ...found, ended: Date.now() };
};

const lookAt = async (phone: Phone, name: string): Promise<Look[]> => {
	const first = await look(phone, name);
	await phone.run(switchLanguage);
	const second = await look(phone, name);
	await phone.run(switchLanguage);
	return [first, second];
};

export type Turn = (orientation: string) => Promise<void>;

type Seen = { looks: { ended: number }[]; faults: string[] };

export const timed = (looks: Seen['looks'], started: number) =>
	looks.map(({ ended, ...seen }, at) => ({
		...seen,
		seconds: Math.round((ended - (looks[at - 1]?.ended ?? started)) / 100) / 10
	}));

export const onItsSide = async (
	phone: Phone,
	turn: Turn,
	part: string,
	work: () => Promise<Seen>
) => {
	try {
		await turn('UIA_DEVICE_ORIENTATION_LANDSCAPERIGHT');
		await until('the page is on its side', () => phone.run(() => innerWidth > innerHeight), 30);
		const started = Date.now();
		const { looks, faults } = await work();
		return publish(phone, part, { about: phone.about, faults, looks: timed(looks, started) });
	} catch (error) {
		await pictures(phone, 'landscape')('failed').catch(console.error);
		throw error;
	} finally {
		await turn('PORTRAIT').catch(console.error);
		await until('the page is upright again', () => phone.run(() => innerWidth < innerHeight)).catch(
			console.error
		);
	}
};

const isOpen = () => document.querySelector('dialog[open]') !== null;

export const closeWindow = () => document.querySelector<HTMLDialogElement>('dialog[open]')?.close();

const openShare = () => document.querySelector<HTMLElement>('footer .primary')?.click();

const openStartOver = () =>
	document
		.querySelector<HTMLDialogElement>('dialog[aria-labelledby="start-over-title"]')
		?.showModal();

const openList = () =>
	document.querySelector<HTMLDialogElement>('dialog[aria-labelledby="reached-title"]')?.showModal();

const keepRunLink = () => {
	Object.defineProperty(navigator, 'share', {
		value: ({ url }: { url: string }) => {
			sessionStorage.setItem('run', new URL(url).hash);
			return Promise.resolve();
		}
	});
	document.querySelector<HTMLElement>('dialog[open] .move')?.click();
};

const sendRunLink = () => {
	if (!sessionStorage.getItem('run'))
		document
			.querySelector<HTMLElement>('dialog[open][aria-labelledby="move-title"] button')
			?.click();
	return sessionStorage.getItem('run');
};

const followRunLink = () => {
	location.hash = sessionStorage.getItem('run') ?? '';
};

const windowsOfTheGame = async (phone: Phone) => {
	await until('the share window is open', () => phone.run(isOpen));
	const looks = [await look(phone, 'share')];
	await phone.run(closeWindow);
	await phone.run(switchLanguage);
	await phone.run(openShare);
	await until('the share window is open in English', () => phone.run(isOpen));
	looks.push(await look(phone, 'share'));
	await phone.run(keepRunLink);
	await until('the page makes a run link', () => phone.run(sendRunLink), 20);
	await phone.run(closeWindow);
	await phone.run(switchLanguage);
	looks.push(...(await lookAt(phone, 'page')));
	await phone.run(openStartOver);
	looks.push(...(await lookAt(phone, 'start-over')));
	await phone.run(closeWindow);
	await phone.run(openList);
	looks.push(...(await lookAt(phone, 'neighbourhoods')));
	await keep(phone, nameAnotherStreet);
	await phone.open();
	await settled(phone);
	await phone.run(followRunLink);
	await until('the page asks about the run link', () => phone.run(isOpen), 30);
	looks.push(...(await lookAt(phone, 'run-link')));
	return { looks, faults: looks.flatMap((seen) => lookFaults(seen)) };
};

export const gameOnItsSide = async (phone: Phone, turn: Turn) => {
	const faults = await onItsSide(phone, turn, 'landscape', () => windowsOfTheGame(phone));
	if (faults.length > 0) throw new Error(faults.join('; '));
};
