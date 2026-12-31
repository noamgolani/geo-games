import { mount, tick } from 'svelte';
import Panel from './boards-panel.svelte';
import type { Progress } from './engine.ts';

let panel: ReturnType<typeof Panel> | undefined;

export const open = async (run: Progress, link: () => string | undefined) => {
	panel ??= mount(Panel, { target: document.body });
	await tick();
	panel.show(run, link);
};
