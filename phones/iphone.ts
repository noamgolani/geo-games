import { writeFileSync } from 'node:fs';
import { playInBothLanguages } from './keyboard.ts';

const game = 'http://localhost:4173';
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
	if (!response.ok) throw new Error(`${method} ${path}: ${value.message}`);
	return value;
};

const { sessionId, capabilities } = await call<{
	sessionId: string;
	capabilities: Record<string, string>;
}>('POST', '', {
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

const tap = async (using: string, value: string) => {
	await call('POST', `${await find(using, value)}/click`, {});
};

const command = <T>(script: string, args: { [key: string]: Json } = {}) =>
	call<T>('POST', `${session}/execute/sync`, { script: `mobile: ${script}`, args: [args] });

type Rect = { x: number; y: number; width: number; height: number };

let goKey: Rect | undefined;

const tapGo = async () => {
	goKey ??= await call<Rect>(
		'GET',
		`${await find('-ios predicate string', 'type == "XCUIElementTypeButton" AND name ==[c] "go"')}/rect`
	);
	const { x, y, width, height } = goKey;
	await command('tap', { x: x + width / 2, y: y + height / 2 });
};

try {
	await playInBothLanguages({
		name: 'iphone',
		about: `${capabilities.deviceName ?? process.env.IPHONE}, iOS ${process.env.IOS}, Safari`,
		run: (script) =>
			inContext(page, () =>
				call('POST', `${session}/execute/sync`, { script: `return (${script})()`, args: [] })
			),
		openInHebrew: async () => {
			await native(() =>
				command('configureLocalization', { keyboard: { name: 'he_IL', layout: 'Hebrew' } })
			);
			await inContext(page, () => call('POST', `${session}/url`, { url: game }));
		},
		tapTextBox: () =>
			native(() =>
				tap('-ios class chain', '**/XCUIElementTypeWebView/**/XCUIElementTypeTextField')
			),
		keyboardShown: () => native(() => command('isKeyboardShown')),
		type: (name) =>
			native(async () => {
				for (const letter of name)
					await tap(
						'-ios predicate string',
						`type == "XCUIElementTypeKey" AND name == "${letter}"`
					);
				await tapGo();
			}),
		screenshot: () =>
			native(async () => Buffer.from(await call<string>('GET', `${session}/screenshot`), 'base64'))
	});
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
}
