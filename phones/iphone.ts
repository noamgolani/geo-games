import { nameAStreet } from './keyboard.ts';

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
			'appium:safariInitialUrl': 'http://localhost:4173',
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

const tap = async (predicate: string) => {
	const found = await call<Record<string, string>>('POST', `${session}/element`, {
		using: '-ios predicate string',
		value: predicate
	});
	await call('POST', `${session}/element/${Object.values(found)[0]}/click`, {});
};

try {
	await nameAStreet({
		name: 'iphone',
		about: `${capabilities.deviceName ?? process.env.IPHONE}, iOS ${process.env.IOS}, Safari`,
		known: /^the named street ends \d+ px below the visible map$/u,
		run: (script) =>
			inContext(page, () =>
				call('POST', `${session}/execute/sync`, { script: `return (${script})()`, args: [] })
			),
		tapTextBox: () =>
			native(() => tap('type == "XCUIElementTypeTextField" AND label CONTAINS "Street or beach"')),
		keyboardShown: () =>
			native(() =>
				call('POST', `${session}/execute/sync`, { script: 'mobile: isKeyboardShown', args: [] })
			),
		type: (name) =>
			native(async () => {
				for (const letter of name)
					await tap(`type == "XCUIElementTypeKey" AND name == "${letter}"`);
				await tap('type == "XCUIElementTypeButton" AND name ==[c] "go"');
			}),
		screenshot: () =>
			native(async () => Buffer.from(await call<string>('GET', `${session}/screenshot`), 'base64'))
	});
} finally {
	await call('DELETE', session);
}
