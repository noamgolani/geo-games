import { expect, test, type Page } from '@playwright/test';
import { camera, landmarksOn, newNamesOn, redrawn, settled as settledCamera } from './map';
import { openWith } from './neighbourhoods';
import { guessStreet } from './play';

const settled = async (page: Page) => {
	await page.evaluate(async () => {
		await Promise.all([...document.fonts].map((face) => face.load()));
	});
	await expect(page.locator('.map')).toHaveAttribute('aria-busy', 'false', { timeout: 15_000 });
};

test.beforeEach(async ({ page }) => {
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await page.route('**/streets.json', (route) =>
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
	await page.route('**/landmarks.json', (route) => route.fulfill({ json: grid }));
	await page.reload();
	await settled(page);
	await page.getByRole('button', { name: 'הבנתי' }).click();
	await page.getByRole('textbox').fill('דיזנגוף');
	await page.getByRole('textbox').press('Enter');
	await page.waitForTimeout(2500);
	await settled(page);
	await expect(page).toHaveScreenshot('landmark-marks.png');
});

for (const name of ['הרברט סמואל', 'דיזנגוף', 'אבן גבירול', 'אלנבי'])
	test(`every landmark in view stays on the map when ${name} gets its name`, async ({ page }) => {
		await page.unroute('**/streets.json');
		await openWith(page, []);
		await redrawn(page);
		const before = await landmarksOn(page);
		expect(before.length).toBeGreaterThan(3);
		await guessStreet(page, name);
		await settledCamera(page);
		await redrawn(page);
		const [west = 0, south = 0, east = 0, north = 0] = (await camera(page)).view;
		const inView = before.filter(
			([lon = 0, lat = 0]) => lon > west && lon < east && lat > south && lat < north
		);
		const after = await landmarksOn(page);
		const lost = inView.filter(
			([lon = 0, lat = 0]) => !after.some(([x = 0, y = 0]) => Math.hypot(x - lon, y - lat) < 0.0005)
		);
		expect(inView.length).toBeGreaterThan(0);
		expect(lost).toEqual([]);
		expect([...new Set(await newNamesOn(page))]).toEqual([name]);
	});
