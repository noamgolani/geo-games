<script lang="ts">
	import '#lib/tokens.css';
	import { onMount } from 'svelte';
	import { asset } from '$app/paths';
	import { guess, loadProgress, newProgress, saveProgress, score } from '#lib/engine.ts';
	import StreetMap from '#lib/StreetMap.svelte';
	import type { StreetFile } from '#lib/streets.ts';
	import { beaconToken, countsVisit } from '#lib/visits.ts';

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

	const storageKey = 'geo-games:progress';

	const readSaved = () => {
		try {
			return localStorage.getItem(storageKey);
		} catch {
			return null;
		}
	};

	const save = () => {
		try {
			localStorage.setItem(storageKey, saveProgress(progress));
		} catch {}
	};

	onMount(async () => {
		if (countsVisit(location.hostname, beaconToken)) {
			const beacon = document.createElement('script');
			beacon.src = 'https://static.cloudflareinsights.com/beacon.min.js';
			beacon.dataset.cfBeacon = JSON.stringify({ token: beaconToken });
			document.body.append(beacon);
		}
		const response = await fetch(asset('streets.json'));
		const loaded: StreetFile = await response.json();
		progress = loadProgress(loaded, readSaved());
		file = loaded;
	});

	const submit = (event: SubmitEvent) => {
		event.preventDefault();
		if (!file) return;
		const result = guess(file, progress, text);
		if (result.matched.length === 0) return;
		progress = result.progress;
		save();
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
	<small>נתוני הרחובות: עיריית תל אביב-יפו, GIS, שכבת צירי רחוב</small>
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

	small {
		margin-block-start: auto;
		padding: var(--space-2) var(--space-4);
		color: var(--ink-muted);
		font: var(--type-credit);
		text-align: center;
	}
</style>
