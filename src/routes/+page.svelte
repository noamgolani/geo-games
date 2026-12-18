<script lang="ts">
	import '#lib/tokens.css';
	import { onMount } from 'svelte';
	import { asset } from '$app/paths';
	import { guess, newProgress } from '#lib/engine.ts';
	import StreetMap from '#lib/StreetMap.svelte';
	import type { StreetFile } from '#lib/streets.ts';

	let file: StreetFile | undefined = $state.raw();
	let progress = $state.raw(newProgress());
	let text = $state('');

	onMount(async () => {
		const response = await fetch(asset('streets.json'));
		file = await response.json();
	});

	const submit = (event: SubmitEvent) => {
		event.preventDefault();
		if (!file) return;
		const result = guess(file, progress, text);
		if (result.matched.length === 0) return;
		progress = result.progress;
		text = '';
	};
</script>

<main>
	<form onsubmit={submit}>
		<label for="guess">שם רחוב</label>
		<input
			id="guess"
			bind:value={text}
			autocomplete="off"
			autocapitalize="off"
			spellcheck="false"
			enterkeyhint="go"
		/>
		<output for="guess" aria-live="polite">רחובות שנמצאו: {progress.named.length}</output>
	</form>
	{#if file}
		<StreetMap {file} named={progress.named} />
	{/if}
</main>

<style>
	:global(body) {
		margin: 0;
		background: var(--paper);
		color: var(--ink);
		font: var(--type-body);
	}

	main {
		display: flex;
		flex-direction: column;
		block-size: 100dvh;
	}

	form {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
		padding: var(--space-3) var(--space-4);
		border-block-end: var(--border-control);
		font: var(--type-status);
	}

	input {
		flex: 1;
		min-inline-size: 0;
		block-size: var(--field-height);
		padding-inline: var(--space-4);
		background: var(--sheet);
		color: var(--ink);
		border: var(--border-control);
		border-radius: var(--radius);
		font: var(--type-field);
	}

	input:focus-visible {
		outline: var(--focus-ring);
		outline-offset: 2px;
	}

	output {
		flex-basis: 100%;
	}
</style>
