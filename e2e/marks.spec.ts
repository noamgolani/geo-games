import { expect, test, type Page } from '@playwright/test';
import { redrawn } from './map';
import { matchesPicture } from './play';

const settled = async (page: Page) => {
	await page.evaluate(async () => {
		await Promise.all([...document.fonts].map((face) => face.load()));
	});
	await expect(page.locator('.map')).toHaveAttribute('aria-busy', 'false', { timeout: 15_000 });
};

test.beforeEach(async ({ page }) => {
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await page.route('**/streets.*.json', (route) =>
		route.fulfill({ path: 'src/lib/sample-streets.json' })
	);
	await page.goto('/');
	await settled(page);
});

test('every landmark mark, drawn in pencil and in ink', async ({ page }) => {
	const ids = [
		'central-bus-station',
		'ben-gurion-headstand',
		'hostages-square',
		'jaffa-clock-tower',
		'hanging-orange-tree',
		'uri-geller-spoon',
		'shalom-tower',
		'azrieli-towers',
		'luna-park',
		'hatikva-market',
		'bloomfield',
		'kikar-hamedina',
		'atarim-square',
		'tel-aviv-university'
	];
	const grid = ids.map((id, index) => ({
		id,
		he: '',
		en: '',
		lon: 34.768 + (index % 4) * 0.005,
		lat: 32.084 - Math.floor(index / 4) * 0.005,
		respectful: id === 'hostages-square',
		labelGate: [],
		near: index % 2 === 0 ? [101] : []
	}));
	await page.route('**/landmarks.*.json', (route) => route.fulfill({ json: grid }));
	await page.reload();
	await settled(page);
	await page.getByRole('button', { name: 'הבנתי' }).click();
	await page.getByRole('textbox').fill('דיזנגוף');
	await page.getByRole('textbox').press('Enter');
	await settled(page);
	await redrawn(page);
	await matchesPicture(page, 'landmark-marks.png');
});
