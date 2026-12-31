import { mount, tick } from 'svelte';
import Panel from './boards-panel.svelte';
import { keepSending, savedScore } from './boards-score.ts';
import type { Matcher, Progress } from './engine.ts';

export { keepSending } from './boards-score.ts';

let panel: ReturnType<typeof Panel> | undefined;

export const open = async (
	link: string,
	lookup: Matcher,
	ownRun: () => Progress,
	linkOf: (lookup: Matcher, run: Progress) => string | undefined
) => {
	panel ??= mount(Panel, { target: document.body });
	await tick();
	const run = ownRun();
	keepSending(lookup);
	panel.show(
		link,
		() => savedScore(lookup),
		(run.named.length + run.beaches.length > 0 && linkOf(lookup, run)) || ''
	);
};
