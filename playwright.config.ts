import { existsSync } from 'node:fs';
import { defineConfig, devices } from '@playwright/test';

const browserLock = '/tmp/geo-games-browser.lock';

if (process.env.CLAUDECODE && !process.env.GITHUB_ACTIONS && !existsSync(browserLock))
	throw new Error(
		`Agents run browser tests on GitHub's runners, not on this machine. To take one screenshot of your own work, hold the shared lock ${browserLock} first.`
	);

export default defineConfig({
	testDir: 'e2e',
	ignoreSnapshots: process.platform !== 'linux',
	expect: { toHaveScreenshot: { threshold: 0 } },
	use: { ...devices['Pixel 7'], locale: 'he-IL', baseURL: 'http://localhost:4173' },
	webServer: {
		command: 'npm run build && npm run preview',
		port: 4173,
		reuseExistingServer: !process.env.CI
	}
});
