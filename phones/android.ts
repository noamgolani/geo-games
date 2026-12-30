import { _android as android } from '@playwright/test';
import { playInBothLanguages, until } from './keyboard.ts';

const [device] = await android.devices({ omitDriverInstall: true });
if (!device) throw new Error('adb shows no Android device');
const shell = async (command: string) => String(await device.shell(command)).trim();

const versionOf = async (app: string) =>
	/versionName=(\S+)/u.exec(await shell(`dumpsys package ${app}`))?.[1] ?? 'unknown';

await shell('pm grant com.android.chrome android.permission.POST_NOTIFICATIONS');
const browser = await device.launchBrowser();
const page = await browser.newPage();
const open = async () => {
	await page.goto('http://localhost:4173');
};
await open();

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
		const box = await until('the text box is on the Android screen', async () => {
			await shell('uiautomator dump /sdcard/window.xml');
			return /resource-id="(?:guess)?" class="android\.widget\.EditText"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/u.exec(
				await shell('cat /sdcard/window.xml')
			);
		});
		const [left, top, right, bottom] = box.slice(1).map(Number);
		await shell(`input tap ${(left + right) / 2} ${(top + bottom) / 2}`);
	},
	keyboardShown: async () => (await shell('dumpsys input_method')).includes('mInputShown=true'),
	type: async (name) => {
		if (/^[a-z]+$/u.test(name)) await shell(`input text ${name}`);
		else await page.keyboard.insertText(name);
		await shell('input keyevent KEYCODE_ENTER');
	},
	screenshot: () => device.screenshot()
});
await device.close();
