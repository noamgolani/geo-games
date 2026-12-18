<script lang="ts">
	import { onMount } from 'svelte';
	import { asset } from '$app/paths';
	import { guess, newProgress, score } from '#lib/engine.ts';
	import StreetMap from '#lib/StreetMap.svelte';
	import type { StreetFile } from '#lib/streets.ts';

	let file: StreetFile | undefined = $state.raw();
	let progress = $state.raw(newProgress());
	let text = $state('');

	const rounding = {
		maximumFractionDigits: 1,
		maximumSignificantDigits: 1,
		roundingPriority: 'morePrecision',
		roundingMode: 'trunc'
	} as const;
	const km = new Intl.NumberFormat('he', { ...rounding, style: 'unit', unit: 'kilometer' });
	const percent = new Intl.NumberFormat('he', { ...rounding, style: 'unit', unit: 'percent' });
	const count = new Intl.NumberFormat('he');
	const tally = $derived(file && score(file, progress));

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
		<output for="guess" aria-live="polite">
			{#if tally}
				{km.format(tally.km)}, {percent.format(tally.percent)} מהעיר, {count.format(tally.named)} מתוך
				{count.format(tally.total)} רחובות
			{/if}
		</output>
	</form>
	{#if file}
		<StreetMap {file} named={progress.named} />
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

	output {
		flex-basis: 100%;
	}
</style>
