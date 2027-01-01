import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, type Page } from '@playwright/test';
import type { Member } from '../src/lib/boards-client.ts';
import { progressKey, saveProgress, unpack } from '../src/lib/engine.ts';
import { onRequest } from '../server/functions/api/boards.ts';
import { localDatabase } from '../server/local-database.ts';
import { en, he } from '../src/lib/boards-strings.ts';
import { settled } from './play.ts';

export const home = 'https://rehov.app';
const own = 'A'.repeat(43);
const secrets = ['E', 'I', 'M', 'Q'].map((last) => 'A'.repeat(42) + last);

export const answered = async (sent: string | null, database = boardsDatabase()) => {
	const request = new Request(`${home}/api/boards`, {
		method: 'POST',
		headers: { Origin: home, 'CF-Connecting-IP': '192.0.2.1' },
		body: sent
	});
	const answer = await onRequest({ request, env: { BOARDS: database } });
	return { status: answer.status, body: await answer.text() };
};

export const boardsDatabase = () => {
	const { sqlite, database } = localDatabase();
	sqlite.exec(readFileSync('server/create-board-tables.sql', 'utf8'));
	return database;
};

export const boardWith = async (database: ReturnType<typeof boardsDatabase>, others: string[]) => {
	const enter = async (more: Record<string, string>) =>
		JSON.parse((await answered(JSON.stringify({ score: [1, 200, 0, 0], ...more }), database)).body);
	const { board } = await enter({ action: 'start', secret: own, nickname: 'שירה' });
	await Promise.all(
		others.map((nickname, at) =>
			enter({ action: 'join', secret: secrets[at] ?? '', board, nickname })
		)
	);
	return `#board=1${board}`;
};

export const play = async (page: Page, database = boardsDatabase(), site = home, link = '') => {
	const asked: string[] = [];
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await page.route(`${site}/**`, async (route) => {
		const { pathname } = new URL(route.request().url());
		asked.push(pathname);
		if (pathname === '/api/boards')
			return route.fulfill(await answered(route.request().postData(), database));
		return route.fulfill({
			path: join('build-boards', pathname === '/' ? 'index.html' : pathname)
		});
	});
	await page.goto(`${site}/${link}`);
	await settled(page);
	return asked;
};

export const keepSecret = (page: Page) =>
	page.addInitScript((secret) => localStorage.setItem('boards-secret', secret), own);

export const keepRuns = (page: Page, normal: number, hard: number) => {
	const { streets } = unpack(JSON.parse(readFileSync('static/streets.json', 'utf8')));
	const runs = [normal, hard].map((count, at) => [
		progressKey(at === 1),
		saveProgress({
			named: streets.slice(0, count).map(({ code }) => code),
			beaches: [],
			hard: at === 1
		})
	]);
	return page.addInitScript((kept) => {
		for (const [key = '', run = ''] of kept)
			if (localStorage.getItem(key) === null) localStorage.setItem(key, run);
	}, runs);
};

export const madeUp = `#board=1${'A'.repeat(22)}`;

export const follow = (page: Page, link: string) =>
	page.evaluate((hash) => {
		location.hash = hash;
	}, link);

export const withShareSheet = (page: Page) =>
	page.addInitScript(() => {
		Object.defineProperty(navigator, 'share', {
			configurable: true,
			value: ({ url }: ShareData) => {
				document.documentElement.dataset.shared = url;
				return Promise.resolve();
			}
		});
	});

export const hide = (page: Page) =>
	page.evaluate(() => {
		Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
		document.dispatchEvent(new Event('visibilitychange'));
	});

export const openBoards = (page: Page, name = 'לוח חברים') =>
	page.getByRole('button', { name }).click();

export const boardCode = (asked: string[]) =>
	asked.filter(
		(path) =>
			path.endsWith('.js') &&
			readFileSync(join('build-boards', path), 'utf8').includes('/api/boards')
	);

export const both = [
	{ locale: 'he-IL', words: he, entry: 'לוח חברים', nickname: 'Maya B', suffix: '' },
	{
		locale: 'en-US',
		words: en,
		entry: 'Friends board',
		nickname: 'סבתא של איתי',
		suffix: '-english'
	}
];

type Said = { boards?: boolean; members?: number | Member[]; refused?: string };

export const serverSays = async (page: Page, answer: Said, status = 200) => {
	await page.unroute('**/api/boards');
	await page.route('**/api/boards', (route) => route.fulfill({ status, json: answer }));
};

export const showBoard = async (page: Page, members: Member[]) => {
	await keepSecret(page);
	await keepRuns(page, 200, 30);
	await play(page);
	await serverSays(page, { boards: true, members });
	await follow(page, madeUp);
	await expect(page.getByRole('dialog').getByRole('row')).toHaveCount(members.length + 1);
	return page.getByRole('dialog');
};
