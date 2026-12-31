import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import Dialogs from './Dialogs.svelte';
import type { mover } from './moving.svelte.ts';
import type { AreaFile } from './stamps.ts';

const moving: ReturnType<typeof mover> = {
	question: undefined,
	open: () => Promise.resolve(),
	leave: () => {},
	take: () => {},
	boards: () => {},
	send: () => Promise.resolve(),
	close: () => {}
};

const rowsPressable = (areas?: AreaFile | null) => {
	const { body } = render(Dialogs, {
		props: {
			moving,
			reached: [
				{
					code: 7,
					named: 1,
					total: 2,
					half: true,
					complete: false,
					he: '',
					en: '',
					map: { he: '', en: '' },
					label: [0, 0]
				}
			],
			beaches: 1,
			shore: 27,
			areas,
			visit: () => {}
		}
	});
	return [...body.matchAll(/<li.*?<button([^>]*)>/gsu)].map(
		([, row]) => !row?.includes('disabled')
	);
};

test('the shore row can be pressed only once the areas file is there or has failed, a neighbourhood always', () => {
	expect(rowsPressable()).toEqual([false, true]);
	expect(rowsPressable(null)).toEqual([true, true]);
	expect(rowsPressable({ codes: [], edges: [], areas: [], parks: [], beaches: [] })).toEqual([
		true,
		true
	]);
});
