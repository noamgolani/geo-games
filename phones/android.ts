import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { _android as android, type Locator, type Page } from '@playwright/test';
import { boardsSite, home } from './boards-site.ts';
import { playBoards } from './boards.ts';
import { glassIn, touchCommand, type Path } from './fingers.ts';
import { addHebrew, hasKey, nextLanguage, tapsFor, tapWord } from './gboard.ts';
import { playInBothLanguages, playOnKeys } from './keyboard.ts';
import { textInBox, until, type Phone } from './phone.ts';
import { pinchAndDrag } from './touch.ts';

const [device] = await android.devices({ omitDriverInstall: true });
if (!device) throw new Error('adb shows no Android device');
const shell = async (command: string) => String(await device.shell(command)).trim();

const versionOf = async (app: string) =>
	/versionName=(\S+)/u.exec(await shell(`dumpsys package ${app}`))?.[1] ?? 'unknown';

await shell('logcat -G 16M');
await shell('pm grant com.android.chrome android.permission.POST_NOTIFICATIONS');
await shell('pm revoke com.android.chrome android.permission.ACCESS_FINE_LOCATION');
await shell('pm revoke com.android.chrome android.permission.ACCESS_COARSE_LOCATION');
const site = process.argv[2] === 'boards' ? boardsSite() : undefined;
const onScreen = async (pattern: RegExp) => {
	await shell('uiautomator dump /sdcard/window.xml');
	const found = pattern.exec(await shell('cat /sdcard/window.xml'));
	if (!found) return null;
	const [left, top, right, bottom] = found.slice(-4).map(Number);
	return { text: found[1], bottom, tap: `input tap ${(left + right) / 2} ${(top + bottom) / 2}` };
};

if (site) {
	await addHebrew({ shell, onScreen });
	console.log(new Date().toISOString(), 'Hebrew is added to Gboard');
}
const browser = await device.launchBrowser(site && { proxy: { server: 'http://127.0.0.1:9' } });
const page = await browser.newPage();
if (site)
	await page.route(`${home}/**`, async (route) => {
		const request = route.request();
		const found = await site.answer(request.url(), request.postData() ?? '');
		await route.fulfill({
			status: found.status,
			headers: Object.fromEntries(found.headers),
			body: Buffer.from(await found.arrayBuffer())
		});
	});
const address = site ? home : 'http://localhost:4173';
const open = async (link = '') => {
	await page.goto(`${address}/${link}`);
};
await open();

type Internals = {
	_connection: {
		toImpl: (page: Page) => {
			delegate: {
				_mainFrameSession: {
					_client: { send: (method: string, options: { enabled: boolean }) => Promise<void> };
				};
			};
		};
	};
};

const letChromeHideThePage = () => {
	const { _connection: connection } = page as Page & Internals;
	const { _mainFrameSession: session } = connection.toImpl(page).delegate;
	const { _client: chrome } = session;
	return chrome.send('Emulation.setFocusEmulationEnabled', { enabled: false });
};

let pageTop: number | undefined;
let englishKeys: string | undefined;
let hebrewKeys: string | undefined;

const dumpKeys = async (file = 'android-keys') => {
	console.log(await shell('uiautomator dump --windows /sdcard/keys.xml'));
	const dump = await shell('cat /sdcard/keys.xml');
	writeFileSync(`phones/results/${file}.xml`, dump);
	return dump;
};

const showHebrewKeys = async () => {
	await shell(nextLanguage(await dumpKeys('android-keys-before-hebrew')));
	return until('Gboard shows its Hebrew keys', async () => {
		const dump = await dumpKeys('android-keys-hebrew');
		return hasKey(dump, 'ש') ? dump : '';
	});
};

const phoneTime = () => shell("date '+%m-%d %H:%M:%S'");

const tellRebuilds = async (name: string, started: string) => {
	const rebuilds = await shell("logcat -d | grep -F 'Reset input view' | tail -5");
	console.log(
		`"${name}" was tapped from ${started} to ${await phoneTime()}. Gboard's rebuilds: ${rebuilds || 'none in the log'}`
	);
};

const keepLostTap = async (name: string) => {
	const input = await shell(
		"logcat -d -b all | grep -iE 'input|latin|anr|freez' | grep -v SettingsToProperties | tail -400"
	);
	writeFileSync('phones/results/android-lost-tap.txt', input);
	const now = tapsFor(await dumpKeys('android-keys-failed'), name);
	console.log(`Gboard's keys now: ${now.letters.join(', ')}, ${await page.evaluate(boxNow)}`);
};

const watchComposing = () => {
	const { dataset } = document.documentElement;
	dataset.composed = '';
	document.addEventListener('compositionupdate', ({ data }) => {
		dataset.composed = data;
	});
};

const boxNow = () => {
	const box = document.querySelector<HTMLInputElement>('#guess');
	const { composed } = document.documentElement.dataset;
	return `"${box?.value}" (${box?.selectionStart} to ${box?.selectionEnd} selected, composed "${composed}")`;
};

const glassPoints = async () => {
	pageTop ??= (
		await until('the toolbar of Chrome is on the Android screen', () =>
			onScreen(
				/resource-id="(com\.android\.chrome:id\/toolbar)"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/u
			)
		)
	).bottom;
	const ratio = await page.evaluate(() => devicePixelRatio);
	const top = pageTop;
	return ([x, y]: Path['from']): Path['from'] => [
		Math.round(x * ratio),
		Math.round(top + y * ratio)
	];
};

const tapMiddle = async (element: Locator) => {
	const box = await element.boundingBox();
	if (!box) throw new Error(`Not shown: ${String(element)}`);
	const onGlass = await glassPoints();
	const [x, y] = onGlass([box.x + box.width / 2, box.y + box.height / 2]);
	await shell(`input tap ${x} ${y}`);
};

const phone: Phone = {
	name: 'android',
	about: [
		`Android ${await shell('getprop ro.build.version.release')}`,
		`Chrome ${await versionOf('com.android.chrome')}`,
		await shell('settings get secure default_input_method'),
		await shell('wm size')
	].join(', '),
	address,
	run: (script) => page.evaluate(script),
	open,
	tapTextBox: async () => {
		const box = await until(
			'the text box is on the Android screen',
			() =>
				onScreen(
					/resource-id="(?:guess|nickname)?" class="android\.widget\.EditText"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/u
				),
			20
		);
		await shell(box.tap);
	},
	keyboardShown: async () => (await shell('dumpsys input_method')).includes('mInputShown=true'),
	type: async (name) => {
		if (/^[a-z]+$/u.test(name)) await shell(`input text ${name}`);
		else {
			if (await page.evaluate(textInBox)) {
				await shell('input keyevent KEYCODE_DEL');
				await until(
					'the delete key empties the text box',
					async () => (await page.evaluate(textInBox)) === ''
				);
			}
			await page.keyboard.insertText(name);
			const typed = await page.evaluate(textInBox);
			if (typed !== name)
				throw new Error(`Before Enter the text box holds "${typed}", not "${name}"`);
		}
		await shell('input keyevent KEYCODE_ENTER');
	},
	tapKeys: async (name) => {
		const dump = /[א-ת]/u.test(name)
			? (hebrewKeys ??= await showHebrewKeys())
			: (englishKeys ??= await dumpKeys());
		const { letters, enter } = tapsFor(dump, name);
		await page.evaluate(watchComposing);
		const before = await page.evaluate(boxNow);
		const held = () => page.evaluate(textInBox);
		const started = await phoneTime();
		const times = await tapWord({ tap: shell, held }, name, letters).catch(async (error) => {
			await tellRebuilds(name, started).catch(console.error);
			await keepLostTap(name).catch(console.error);
			throw error;
		});
		console.log(
			`Gboard: ${before}, ${letters.join(', ')}, ${times}, ${await page.evaluate(boxNow)}, Enter: ${enter}`
		);
		await shell(enter);
		await tellRebuilds(name, started);
	},
	swipeUp: async () => {
		const [, width, height] = /(\d+)x(\d+)/u.exec(await shell('wm size')) ?? [];
		const across = Number(width) / 2;
		const down = Number(height);
		await shell(`input swipe ${across} ${down * 0.75} ${across} ${down * 0.35} 400`);
	},
	fingers: async (paths) => {
		const glass = glassIn(await shell('su 0 getevent -lp'));
		const [, width, height] = /(\d+)x(\d+)/u.exec(await shell('wm size')) ?? [];
		const onGlass = await glassPoints();
		const placed = paths.map(({ from, to }) => ({ from: onGlass(from), to: onGlass(to) }));
		const said = await shell(touchCommand(glass, [Number(width), Number(height)], placed));
		if (said) throw new Error(`The touch on ${JSON.stringify(glass)} failed: ${said}`);
	},
	leaveApp: async (meanwhile) => {
		await letChromeHideThePage();
		await shell('input keyevent KEYCODE_HOME');
		await until('the page knows that Chrome is in the background', () =>
			page.evaluate(() => document.visibilityState === 'hidden')
		);
		await meanwhile();
		await shell('monkey -p com.android.chrome -c android.intent.category.LAUNCHER 1');
	},
	screenshot: () => device.screenshot(),
	placeAt: ([longitude, latitude]) => {
		execFileSync('adb', ['emu', 'geo', 'fix', String(longitude), String(latitude)], {
			stdio: 'inherit'
		});
	},
	tapButton: (label) => tapMiddle(page.getByRole('button', { name: label, exact: true })),
	locationQuestion: async () => {
		const button = await onScreen(
			/text="(Allow while visiting the site|While using the app)"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/u
		);
		return (
			button && {
				text: String(button.text),
				allow: async () => {
					await shell(button.tap);
				}
			}
		);
	}
};
await (site ? playBoards(phone, site) : playInBothLanguages(phone));
if (site) {
	await playOnKeys({ ...phone, tapTextBox: () => tapMiddle(page.locator('#guess')) });
	await pinchAndDrag(phone);
}
await device.close();
