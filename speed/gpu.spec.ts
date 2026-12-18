import { test } from '@playwright/test';
import { guessUntilIdle } from './speed.spec.ts';

test.use({
	launchOptions: {
		args: ['--ignore-gpu-blocklist', '--enable-gpu-compositing', '--enable-gpu-rasterization']
	}
});

for (const variant of ['base', 'split'])
	test(`a guess, variant ${variant} gpu`, guessUntilIdle(variant));
