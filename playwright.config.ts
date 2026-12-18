import { defineConfig, devices } from '@playwright/test';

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
