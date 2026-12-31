import { mount, tick } from 'svelte';
import Panel from './boards-panel.svelte';
import type { Matcher, Progress } from './engine.ts';

let panel: ReturnType<typeof Panel> | undefined;

export const totalsOf = ({ streets }: Pick<Matcher, 'streets'>, { named }: Progress) => {
	const scored = streets.filter(({ code }) => named.includes(code));
	return [scored.length, Math.round(scored.reduce((sum, { km }) => sum + km, 0) * 1000)];
};

export const open = async (
	link: string,
	lookup: Matcher,
	ownRun: (hard?: boolean) => Progress,
	linkOf: (lookup: Matcher, run: Progress) => string | undefined
) => {
	panel ??= mount(Panel, { target: document.body });
	await tick();
	const run = ownRun();
	panel.show(
		link,
		() => [false, true].flatMap((hard) => totalsOf(lookup, ownRun(hard))),
		(run.named.length + run.beaches.length > 0 && linkOf(lookup, run)) || ''
	);
};
