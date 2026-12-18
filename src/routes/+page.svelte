<script lang="ts">
	import { onMount } from 'svelte';
	import { asset } from '$app/paths';
	import { guess, matcher, newProgress } from '#lib/engine.ts';
	import StreetMap from '#lib/StreetMap.svelte';
	import type { StreetFile } from '#lib/streets.ts';

	let file: StreetFile | undefined = $state.raw();
	let progress = $state.raw(newProgress());
	let text = $state('');
	let missed = $state(false);
	let focus: number[] = $state.raw([]);
	let box: HTMLInputElement | undefined = $state();
	const lookup = $derived(file && matcher(file));

	onMount(async () => {
		const response = await fetch(asset('streets.json'));
		file = await response.json();
	});

	const submit = (event: SubmitEvent) => {
		event.preventDefault();
		if (!lookup) return;
		const result = guess(lookup, progress, text);
		text = '';
		box?.focus();
		missed = result.matched.length === 0;
		if (missed) return;
		progress = result.progress;
		focus = result.matched;
	};
</script>

<main>
	<form onsubmit={submit} class:missed>
		<label for="guess">שם רחוב</label>
		<input
			id="guess"
			bind:this={box}
			bind:value={text}
			oninput={() => (missed = false)}
			autocomplete="off"
			autocapitalize="off"
			spellcheck="false"
			enterkeyhint="go"
		/>
		<p aria-live="polite">{missed ? 'לא נמצא' : ''}</p>
		<output for="guess" aria-live="polite">רחובות שנמצאו: {progress.named.length}</output>
	</form>
	{#if file}
		<StreetMap {file} named={progress.named} {focus} />
	{/if}
</main>

<style>
	:global(body) {
		margin: 0;
		font-family: system-ui, sans-serif;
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
		gap: 0.5rem;
		padding: 0.75rem;
	}

	input {
		flex: 1;
		min-inline-size: 0;
		padding: 0.5rem;
		font: inherit;
		font-size: 1rem;
	}

	p {
		margin: 0;
	}

	output {
		flex-basis: 100%;
	}

	@media (prefers-reduced-motion: no-preference) {
		.missed input {
			animation: shake 0.3s;
		}
	}

	@keyframes shake {
		25% {
			translate: 0.5rem;
		}

		75% {
			translate: -0.5rem;
		}
	}
</style>
