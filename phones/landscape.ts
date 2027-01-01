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
	return {
		lang: document.documentElement.lang,
		width: innerWidth,
		height: innerHeight,
		titleLines: new Set([...title.getClientRects()].map(({ top }) => Math.round(top))).size,
		safe: { left, right, bottom },
		content: {
			left: Math.round(Math.min(...content.map((box) => box.left))),
			right: Math.round(innerWidth - Math.max(...content.map((box) => box.right))),
			bottom: Math.round(innerHeight - Math.max(...content.map((box) => box.bottom)))
		},
		scrolls: shown.scrollHeight - shown.clientHeight
	};
};

const measureRows = () => {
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
	return { broken, rows };
};

type Look = ReturnType<typeof measure> & ReturnType<typeof measureRows> & { name: string };

export const lookFaults = ({
	name,
	lang,
	titleLines,
	safe,
	content,
	scrolls,
	broken,
	rows
}: Look) => {
	if (safe.left + safe.right === 0) return ['the phone reports no safe area at its sides'];
	return [
		...(['left', 'right', 'bottom'] as const)
			.filter(
				(side) => content[side] < Math.floor(safe[side]) && !(side === 'bottom' && scrolls > 0)
			)
			.map(
				(side) =>
					`${name} (${lang}) has content ${content[side]} px from the ${side} edge, inside the ${safe[side]} px the phone keeps for itself`
			),
		...(name === 'page' && lang === 'he' && titleLines > 1
			? [`the title of the page takes ${titleLines} lines`]
			: []),
		...broken.map((word) => `${name} (${lang}) breaks the nickname ${word} inside a word`),
		...(name === 'board' && rows < 2 ? [`${name} (${lang}) shows the text of ${rows} rows`] : [])
	];
};

const switchLanguage = () => {
	document.querySelector<HTMLElement>('.title .link')?.click();
};

const lookAt = async (phone: Phone, name: string, place = () => {}): Promise<Look[]> => {
	const look = async () => {
		await phone.run(place);
		await wait(1000);
		const found = { ...(await phone.run(measure)), ...(await phone.run(measureRows)) };
		await pictures(phone, 'landscape')(`${name}-${found.lang}`);
		return { name, ...found };
	};
	const first = await look();
	await phone.run(switchLanguage);
	const second = await look();
	await phone.run(switchLanguage);
	return [first, second];
};

type Turn = (orientation: string) => Promise<void>;

const onItsSide = async (phone: Phone, turn: Turn, part: string, work: () => Promise<Look[]>) => {
	try {
		await turn('UIA_DEVICE_ORIENTATION_LANDSCAPERIGHT');
		await until('the page is on its side', () => phone.run(() => innerWidth > innerHeight), 30);
		const looks = await work();
		return publish(phone, part, {
			about: phone.about,
			faults: looks.flatMap((look) => lookFaults(look)),
			looks
		});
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

const closeWindow = () => document.querySelector<HTMLDialogElement>('dialog[open]')?.close();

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
	const looks = await lookAt(phone, 'share');
	await phone.run(keepRunLink);
	await until('the page makes a run link', () => phone.run(sendRunLink), 20);
	await phone.run(closeWindow);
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
	return [...looks, ...(await lookAt(phone, 'run-link'))];
};

export const gameOnItsSide = async (phone: Phone, turn: Turn) => {
	const faults = await onItsSide(phone, turn, 'landscape', () => windowsOfTheGame(phone));
	if (faults.length > 0) throw new Error(faults.join('; '));
};

const toFirstRows = () => document.querySelector('dialog[open]')?.scrollTo(0, 0);

const toOwnRow = () =>
	document
		.querySelector('dialog[open] li:has([role="rowheader"] b)')
		?.scrollIntoView({ block: 'end' });

export const boardOnItsSide = (phone: Phone, turn: Turn) =>
	onItsSide(phone, turn, 'landscape-board', async () => [
		...(await lookAt(phone, 'board', toFirstRows)),
		...(await lookAt(phone, 'board-own-row', toOwnRow))
	]);
