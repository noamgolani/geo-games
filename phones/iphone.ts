import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { serve } from './boards-server.ts';
import { boardsSite, home } from './boards-site.ts';
import { playAndTurnBoards } from './boards-turned.ts';
import { newSession } from './phone.ts';
import { playInBothLanguages } from './keyboard.ts';
import { gameOnItsSide } from './landscape.ts';
import type { Phone } from './phone.ts';
import { countRequests, visits } from './requests.ts';
import { pinchAndDrag } from './touch.ts';

const tellTheTime = (what: string) => {
	console.log(`${what} ${Math.round(process.uptime())} s after this step began`);
};
process.on('exit', () => tellTheTime('The iPhone is done'));

const step = process.argv[2];
const site = step ? boardsSite() : undefined;
const rounds = new Map(
	site &&
		['1/', '2/', '3/'].map((folder) => [folder, countRequests(site.answer, 1000, folder)] as const)
);
const server =
	site &&
	(await serve(
		{ answer: (path, ...rest) => (rounds.get(path.slice(1, 3)) ?? site).answer(path, ...rest) },
		8443
	));
if (server)
	execFileSync('xcrun', [
		'simctl',
		'keychain',
		String(process.env.UDID),
		'add-root-cert',
		server.certificate
	]);

const game = site ? home : 'http://localhost:4173';
const appium = 'http://127.0.0.1:4723/session';

type Json = string | number | boolean | undefined | Json[] | { [key: string]: Json };

const call = async <T>(
	method: string,
	path: string,
	body?: { [key: string]: Json }
): Promise<T> => {
	const response = await fetch(appium + path, {
		method,
		headers: { 'content-type': 'application/json' },
		body: body && JSON.stringify(body)
	});
	const { value } = await response.json();
	if (!response.ok) throw new Error(`${method} ${path}: ${value.error}: ${value.message}`);
	return value;
};

const startSession = () =>
	newSession<{ sessionId: string; capabilities: Record<string, string> }>(appium, {
		capabilities: {
			alwaysMatch: {
				platformName: 'iOS',
				browserName: 'Safari',
				'appium:automationName': 'XCUITest',
				'appium:deviceName': process.env.IPHONE,
				'appium:platformVersion': process.env.IOS,
				'appium:udid': process.env.UDID,
				'appium:isHeadless': true,
				'appium:forceSimulatorSoftwareKeyboardPresence': true,
				'appium:safariInitialUrl': game,
				'appium:usePreinstalledWDA': true,
				'appium:prebuiltWDAPath': `${process.env.WDA}/Build/Products/Debug-iphonesimulator/WebDriverAgentRunner-Runner.app`,
				'appium:simulatorStartupTimeout': 300_000,
				'appium:wdaLaunchTimeout': 300_000,
				'appium:wdaConnectionTimeout': 300_000,
				'appium:webviewConnectTimeout': 60_000,
				'appium:newCommandTimeout': 300
			}
		}
	});

const { sessionId, capabilities } = await startSession().catch((error) => {
	if (!String(error).includes('did not return any connected web applications')) throw error;
	console.log(new Date().toISOString(), `Safari is started once more. ${error}`);
	return startSession();
});

tellTheTime('Safari is ready');

const session = `/${sessionId}`;
const page = await call<string>('GET', `${session}/context`);
const inContext = async <T>(name: string, work: () => Promise<T>) => {
	await call('POST', `${session}/context`, { name });
	return work();
};
const native = <T>(work: () => Promise<T>) => inContext('NATIVE_APP', work);

const find = async (using: string, value: string) => {
	const found = await call<Record<string, string>>('POST', `${session}/element`, { using, value });
	return `${session}/element/${Object.values(found)[0]}`;
};

const textBox = [
	'-ios class chain',
	'**/XCUIElementTypeWebView/**/XCUIElementTypeTextField'
] as const;

const hereButton = () => {
	const button = document.querySelector('button.here');
	const { x = 0, y = 0 } = button?.getBoundingClientRect() ?? {};
	return { x, y, label: button?.ariaLabel };
};

const alertButtons = async () => {
	try {
		return await call<string[]>('POST', `${session}/execute/sync`, {
			script: 'mobile: alert',
			args: [{ action: 'getButtons' }]
		});
	} catch (error) {
		if (String(error).includes('no such alert')) return null;
		throw error;
	}
};

const tap = async (using: string, value: string) => {
	await call('POST', `${await find(using, value)}/click`, {});
};

const safari = 'com.apple.mobilesafari';

const command = (script: string, options: { [key: string]: Json }) =>
	call('POST', `${session}/execute/sync`, { script, args: [options] });

try {
	const phone: Phone = {
		name: 'iphone',
		about: `${capabilities.deviceName ?? process.env.IPHONE}, iOS ${process.env.IOS}, Safari`,
		address: game,
		run: (script) =>
			inContext(page, () =>
				call('POST', `${session}/execute/sync`, { script: `return (${script})()`, args: [] })
			),
		open: (link = '') =>
			inContext(page, () => call('POST', `${session}/url`, { url: `${game}/${link}` })),
		tapTextBox: () => native(() => tap(...textBox)),
		keyboardShown: () =>
			native(() =>
				call('POST', `${session}/execute/sync`, { script: 'mobile: isKeyboardShown', args: [] })
			),
		formBar: () =>
			native(async () => {
				const [box, bar] = [
					await find(...textBox),
					await find(
						'-ios class chain',
						'**/XCUIElementTypeToolbar[$type == "XCUIElementTypeButton" AND name == "Done"$]'
					)
				];
				const [from, to] = await Promise.all(
					[box, bar].map((part) => call<{ y: number }>('GET', `${part}/rect`))
				);
				return (to?.y ?? Number.NaN) - (from?.y ?? Number.NaN);
			}),
		type: (name) =>
			native(async () => {
				if (/^[a-z]+$/u.test(name))
					for (const letter of name)
						await tap(
							'-ios predicate string',
							`type == "XCUIElementTypeKey" AND name ==[c] "${letter}"`
						);
				else await call('POST', `${await find(...textBox)}/value`, { text: name });
				await tap(
					'-ios predicate string',
					'type == "XCUIElementTypeButton" AND (name ==[c] "go" OR name ==[c] "return")'
				);
			}),
		swipeUp: () =>
			native(async () => {
				await command('mobile: swipe', { direction: 'up' });
			}),
		fingers: async (paths) => {
			const inPage = await phone.run(hereButton);
			await native(async () => {
				const button = await find('-ios predicate string', `label == "${inPage.label}"`);
				const onGlass = await call<{ x: number; y: number }>('GET', `${button}/rect`);
				const move = ([x, y]: [number, number], duration: number) => ({
					type: 'pointerMove',
					duration,
					x: Math.round(x + onGlass.x - inPage.x),
					y: Math.round(y + onGlass.y - inPage.y)
				});
				await call('POST', `${session}/actions`, {
					actions: paths.map(({ from, to }, finger) => ({
						type: 'pointer',
						id: `finger${finger + 1}`,
						parameters: { pointerType: 'touch' },
						actions: [
							move(from, 0),
							{ type: 'pointerDown', button: 0 },
							move(to, 500),
							{ type: 'pause', duration: 300 },
							{ type: 'pointerUp', button: 0 }
						]
					}))
				});
			});
		},
		leaveApp: (meanwhile) =>
			native(async () => {
				await command('mobile: backgroundApp', { seconds: -1 });
				await meanwhile();
				await command('mobile: activateApp', { bundleId: safari });
			}),
		screenshot: () =>
			native(async () => Buffer.from(await call<string>('GET', `${session}/screenshot`), 'base64')),
		placeAt: ([longitude, latitude]) => {
			execFileSync(
				'xcrun',
				['simctl', 'location', String(process.env.UDID), 'set', `${latitude},${longitude}`],
				{ stdio: 'inherit' }
			);
		},
		tapButton: (label) => native(() => tap('-ios predicate string', `label == "${label}"`)),
		locationQuestion: () =>
			native(async () => {
				const buttons = await alertButtons();
				if (!buttons) return null;
				const text = await call<string>('GET', `${session}/alert/text`);
				const buttonLabel = buttons.find((label) =>
					/^Allow(?: While Using (?:the )?App)?$/u.test(label)
				);
				if (!buttonLabel)
					throw new Error(
						`The iPhone asks "${text}" with only these buttons: ${buttons.join(', ')}`
					);
				return {
					text: `${text} [${buttonLabel}]`,
					allow: () =>
						native(() =>
							call('POST', `${session}/execute/sync`, {
								script: 'mobile: alert',
								args: [{ action: 'accept', buttonLabel }]
							})
						)
				};
			})
	};
	const turn = (orientation: string) =>
		native(() => call<void>('POST', `${session}/orientation`, { orientation }));
	if (!site) {
		await playInBothLanguages(phone);
		await gameOnItsSide(phone, turn);
		await pinchAndDrag(phone);
	} else if (step === 'boards') await playAndTurnBoards(phone, site, turn);
	const found: string[] = [];
	for (const [folder, { faults, seen }] of rounds)
		for (const visit of visits) {
			await phone.open(`${folder}${visit}/`);
			const faulty = (await faults(visit)).map((fault) => folder + fault);
			console.log(folder + visit, faulty.length === 0 ? 'one request for each file' : faulty);
			found.push(...faulty);
			mkdirSync('phones/results', { recursive: true });
			writeFileSync(
				`phones/results/iphone-requests-${folder[0]}.json`,
				JSON.stringify(seen, null, '\t')
			);
		}
	if (found.length > 0) throw new Error(found.join('; '));
} catch (error) {
	await native(async () =>
		writeFileSync(
			'phones/results/iphone-failed.xml',
			await call<string>('GET', `${session}/source`)
		)
	).catch(console.error);
	throw error;
} finally {
	await call('DELETE', session);
	server?.close();
}
