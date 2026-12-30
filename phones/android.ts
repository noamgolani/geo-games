import { execFileSync } from 'node:child_process';
import { _android as android } from '@playwright/test';
import { playInBothLanguages } from './keyboard.ts';
import { until } from './phone.ts';

const [device] = await android.devices({ omitDriverInstall: true });
if (!device) throw new Error('adb shows no Android device');
const shell = async (command: string) => String(await device.shell(command)).trim();

const versionOf = async (app: string) =>
	/versionName=(\S+)/u.exec(await shell(`dumpsys package ${app}`))?.[1] ?? 'unknown';

await shell('pm grant com.android.chrome android.permission.POST_NOTIFICATIONS');
await shell('pm revoke com.android.chrome android.permission.ACCESS_FINE_LOCATION');
await shell('pm revoke com.android.chrome android.permission.ACCESS_COARSE_LOCATION');
const browser = await device.launchBrowser();
const page = await browser.newPage();
const open = async () => {
	await page.goto('http://localhost:4173');
};
await open();

const onScreen = async (pattern: RegExp) => {
	await shell('uiautomator dump /sdcard/window.xml');
	const found = pattern.exec(await shell('cat /sdcard/window.xml'));
	if (!found) return null;
	const [left, top, right, bottom] = found.slice(-4).map(Number);
	return { text: found[1], bottom, tap: `input tap ${(left + right) / 2} ${(top + bottom) / 2}` };
};

let pageTop: number | undefined;

await playInBothLanguages({
	name: 'android',
	about: [
		`Android ${await shell('getprop ro.build.version.release')}`,
		`Chrome ${await versionOf('com.android.chrome')}`,
		await shell('settings get secure default_input_method'),
		await shell('wm size')
	].join(', '),
	run: (script) => page.evaluate(script),
	openInHebrew: open,
	tapTextBox: async () => {
		const box = await until('the text box is on the Android screen', () =>
			onScreen(
				/resource-id="(?:guess)?" class="android\.widget\.EditText"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/u
			)
		);
		await shell(box.tap);
	},
	keyboardShown: async () => (await shell('dumpsys input_method')).includes('mInputShown=true'),
	type: async (name) => {
		if (/^[a-z]+$/u.test(name)) await shell(`input text ${name}`);
		else await page.keyboard.insertText(name);
		await shell('input keyevent KEYCODE_ENTER');
	},
	screenshot: () => device.screenshot(),
	placeAt: ([longitude, latitude]) => {
		execFileSync('adb', ['emu', 'geo', 'fix', String(longitude), String(latitude)], {
			stdio: 'inherit'
		});
	},
	tapButton: async (label) => {
		pageTop ??= (
			await until('the toolbar of Chrome is on the Android screen', () =>
				onScreen(
					/resource-id="(com\.android\.chrome:id\/toolbar)"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/u
				)
			)
		).bottom;
		const box = await page.getByRole('button', { name: label, exact: true }).boundingBox();
		if (!box) throw new Error(`The button "${label}" is not shown`);
		const ratio = await page.evaluate(() => devicePixelRatio);
		const x = Math.round((box.x + box.width / 2) * ratio);
		const y = Math.round(pageTop + (box.y + box.height / 2) * ratio);
		await shell(`input tap ${x} ${y}`);
	},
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
});
await device.close();
