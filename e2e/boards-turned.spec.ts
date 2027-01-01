import { expect, test } from '@playwright/test';
import type { Member } from '../src/lib/boards-client.ts';
import { both, home, showBoard } from './boards-play.ts';
import { matchesPicture } from './play.ts';

const today = new Date().toISOString().slice(0, 10);

const long: Member[] = ['Alexandra', 'שירה', 'אלכסנדרה הגדולה מיפו', 'Alexandra Montefiore'].map(
	(nickname, at) => ({ nickname, own: at === 1, day: today, score: [90 - at, 27_000, 9, 2700] })
);

for (const { locale, suffix } of both)
	test.describe(`a board on a phone that is turned, in ${locale}`, () => {
		test.use({ locale, viewport: { width: 360, height: 740 } });

		test('the headings stay under the title, and long nicknames stay on one line', async ({
			page
		}) => {
			const dialog = await showBoard(page, long);
			await page.setViewportSize({ width: 874, height: 338 });
			await expect(dialog).toHaveCSS('width', '560px');
			await dialog.evaluate((element) => {
				element.scrollTop = 60;
			});
			const gap = () =>
				dialog.evaluate((element) => {
					const [title, headings] = ['.sets-top', '[role="table"] > [role="row"]'].map((part) =>
						element.querySelector(part)?.getBoundingClientRect()
					);
					return (headings?.top ?? NaN) - (title?.bottom ?? NaN);
				});
			await expect.poll(gap).toBeCloseTo(-1, 0);
			const heights = await dialog
				.locator('[role="rowheader"] bdi')
				.evaluateAll((all) => all.map((name) => name.getBoundingClientRect().height));
			expect(Math.max(...heights)).toBeLessThan(30);
			await dialog.evaluate((element) => {
				element.scrollTop = 0;
			});
			await matchesPicture(page, `board-turned${suffix}.png`);
		});
	});

for (const { locale, words } of both)
	test.describe(`a press on a board on a turned phone, in ${locale}`, () => {
		test.use({ locale, viewport: { width: 874, height: 338 } });

		test('what a press did is said beside the buttons, and two rows stay in view', async ({
			page,
			context
		}) => {
			await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: home });
			const dialog = await showBoard(page, long);
			await dialog.getByRole('button', { name: words.copy }).click();
			const said = dialog.getByText(words.copied);
			await expect(said).toBeVisible();
			const [line, button, second] = await Promise.all(
				[
					said,
					dialog.getByRole('button', { name: words.copy }),
					dialog.getByRole('rowheader').nth(1)
				].map((part) => part.boundingBox())
			);
			const middle = (box = line) => (box?.y ?? NaN) + (box?.height ?? NaN) / 2;
			expect(Math.abs(middle() - middle(button))).toBeLessThan(4);
			expect((second?.y ?? NaN) + (second?.height ?? NaN)).toBeLessThanOrEqual(338 - 20);
		});
	});
