import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
	ignoreSnapshots: process.platform !== 'linux',
	expect: { toHaveScreenshot: { threshold: 0 } },
	use: { ...devices['Pixel 7'], locale: 'he-IL', baseURL: 'http://localhost:4173' },
	projects: [
		{
			name: 'e2e',
			testDir: 'e2e',
			snapshotPathTemplate:
				'{testDir}/{testFileDir}/{testFileName}-snapshots/{arg}{-snapshotSuffix}{ext}'
		},
		{ name: 'speed', testDir: 'speed' }
	],
	webServer: {
		command: 'npm run build && npm run preview',
		port: 4173,
		reuseExistingServer: !process.env.CI
	}
});
