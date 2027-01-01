import { expect, test } from 'vitest';
import { en } from '../src/lib/boards-strings.ts';
import { pressPrimary, sendAsDana, startBoard } from './boards-turned.ts';
import { panelNow } from './boards.ts';

const pressedWhile = async (titles: string[]) => {
	const pressed: unknown[] = [];
	await startBoard(
		{
			run: (script) => {
				if (script !== panelNow) pressed.push(script);
				return Promise.resolve(
					script === panelNow ? { title: titles.shift(), text: '' } : undefined
				) as never;
			}
		},
		en
	);
	return pressed;
};

test('a start that is not answered in time is sent again from the list of boards', async () => {
	const { start, list, ready } = en.titles;
	expect(await pressedWhile([start, ready])).toEqual([sendAsDana]);
	expect(await pressedWhile([start, list, start, ready])).toEqual([
		sendAsDana,
		pressPrimary,
		sendAsDana
	]);
});
