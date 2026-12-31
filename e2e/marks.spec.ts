import { expect, test, type Page } from '@playwright/test';
import { areasReady, centreOn, hiddenNames, landmarkLabels, redrawn } from './map';
import { mapMatches, matchesPicture } from './play';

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

for (const { locale, name, suffix } of [
	{ locale: 'he-IL', name: 'אוניברסיטת תל אביב', suffix: '' },
	{ locale: 'en-US', name: 'Tel Aviv University', suffix: '-english' }
])
	test.describe(`a landmark name at the edge of the screen in ${locale}`, () => {
		test.use({ locale });

		test('it is hidden while the edge cuts it, and comes back when the map moves', async ({
			page
		}) => {
			const mark: [number, number] = [34.78, 32.08];
			const [lon, lat] = mark;
			const landmark = {
				id: 'tel-aviv-university',
				he: 'אוניברסיטת תל אביב',
				en: 'Tel Aviv University',
				lon,
				lat,
				respectful: false,
				labelGate: [],
				near: []
			};
			await page.route('**/landmarks.*.json', (route) => route.fulfill({ json: [landmark] }));
			await page.reload();
			await settled(page);
			await areasReady(page);
			await page.locator('.note button').click();
			const width = await page.locator('.map').evaluate((map) => map.clientWidth);
			const beside = (width / 2 - 20) * (360 / (512 * 2 ** 15));
			await centreOn(page, [lon - beside, lat], 15);
			await redrawn(page);
			await expect.poll(() => hiddenNames(page)).toContain(name);
			await mapMatches(page, `landmark-name-cut${suffix}.png`);
			await centreOn(page, mark, 15);
			await redrawn(page);
			await expect.poll(() => landmarkLabels(page)).toEqual([name]);
			await expect.poll(() => hiddenNames(page)).not.toContain(name);
			await mapMatches(page, `landmark-name-whole${suffix}.png`);
		});
	});
