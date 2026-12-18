import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
	ignoreSnapshots: process.platform !== 'linux',
	expect: { toHaveScreenshot: { threshold: 0 } },
	use: { ...devices['Pixel 7'], baseURL: 'http://localhost:4173' },
	projects: [
		{ name: 'e2e', testDir: 'e2e' },
		{ name: 'speed', testDir: 'speed' },
		{ name: 'speed-next', testDir: 'speed-next' }
	],
	webServer: {
		command: 'npm run build && npm run preview',
		port: 4173,
		reuseExistingServer: !process.env.CI
	}
});
