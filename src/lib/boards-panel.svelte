<script lang="ts">
	import { type Failure, type Listed, myBoards } from './boards-client.ts';
	import { labelParts, plainLabel } from './boards-label.ts';
	import * as strings from './boards-strings.ts';
	import type { Progress } from './engine.ts';
	import { en, t } from './language.svelte.ts';

	const home = 'https://rehov.app/';

	let dialog: HTMLDialogElement | undefined = $state.raw();
	let found: Listed[] | Failure | 'loading' | 'elsewhere' = $state.raw('loading');
	let game = $state('');

	const words = $derived(t() === en ? strings.en : strings.he);
	const boards = $derived(Array.isArray(found) ? found : []);
	const line = $derived(Array.isArray(found) ? words.empty : words[found]);

	const load = async () => {
		found = await myBoards();
	};

	export const show = ({ named, beaches }: Progress, link: () => string | undefined) => {
		if (location.origin + '/' === home) {
			found = 'loading';
			void load();
		} else {
			found = 'elsewhere';
			game = (named.length + beaches.length > 0 && link()) || '';
		}
		dialog?.showModal();
	};
</script>

<dialog class="sets" bind:this={dialog} aria-labelledby="boards-title">
	<div class="sets-top">
		<h2 id="boards-title">{words.title}</h2>
		<button type="button" class="link" onclick={() => dialog?.close()}>{words.close}</button>
	</div>
	<div aria-live="polite">
		{#if boards.length === 0}
			<p style:color="var(--ink)" style:margin-block="var(--space-1) var(--space-4)">{line}</p>
		{/if}
	</div>
	{#if boards.length > 0}
		<ul>
			{#each boards as { board, names, members } (board)}
				{@const parts = labelParts(t(), names, members)}
				<li style:--share="0">
					<button type="button" aria-label={plainLabel(parts)}>
						<span>
							{#each parts as { text, name } (text)}
								{#if name}<bdi>{text}</bdi>{:else}{text}{/if}
							{/each}
						</span>
						<span class="count"></span>
					</button>
				</li>
			{/each}
		</ul>
		<p style:margin-block="var(--space-4)">{words.invited}</p>
	{/if}
	{#if found === 'elsewhere'}
		<div class="actions">
			<a
				href={home}
				style:flex="auto"
				style:justify-content="center"
				style:background="var(--ink)"
				style:color="var(--sheet)"
			>
				{words.there}
			</a>
			{#if game}
				<a href={home + game} style:flex="auto" style:justify-content="center">{words.bring}</a>
			{/if}
		</div>
	{:else if Array.isArray(found) || found === 'loading'}
		<button type="button" class="primary" disabled={found === 'loading'}>{words.start}</button>
	{:else}
		<button type="button" class="primary" onclick={load}>{words.retry}</button>
	{/if}
</dialog>
