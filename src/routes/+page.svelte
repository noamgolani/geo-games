<script lang="ts">
	import { onMount } from 'svelte';
	import { asset } from '$app/paths';
	import { guess, loadProgress, matcher, newProgress, saveProgress, score } from '#lib/engine.ts';
	import StreetMap from '#lib/StreetMap.svelte';
	import type { Street, StreetFile } from '#lib/streets.ts';
	import { beaconToken, countsVisit } from '#lib/visits.ts';

	let file: StreetFile | undefined = $state.raw();
	let progress = $state.raw(newProgress());
	let text = $state('');
	let said: '' | 'found' | 'again' | 'missed' = $state('');
	let found: Street[] = $state.raw([]);
	let focus: number[] = $state.raw([]);
	let box: HTMLInputElement | undefined = $state();
	const lookup = $derived(file && matcher(file));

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

	const shake = () => {
		const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
		const motion = box?.animate(still ? [] : { translate: ['0', '6px', '-6px', '6px', '0'] }, 320);
		if (motion)
			motion.onfinish = () => {
				if (said === 'missed') text = '';
			};
	};

	const submit = (event: SubmitEvent) => {
		event.preventDefault();
		if (!file || !lookup || text.trim() === '') return;
		const result = guess(lookup, progress, text);
		box?.focus();
		if (result.matched.length === 0) {
			said = 'missed';
			shake();
			return;
		}
		text = '';
		progress = result.progress;
		if (result.added.length > 0) save();
		found = file.streets.filter((street) => result.matched.includes(street.code));
		said = result.added.length === 0 ? 'again' : 'found';
		focus = result.matched;
	};
</script>

<main>
	<form onsubmit={submit} class:missed={said === 'missed'}>
		<label for="guess">שם רחוב</label>
		<input
			id="guess"
			bind:this={box}
			bind:value={text}
			oninput={() => {
				if (said === 'missed') said = '';
			}}
			autocomplete="off"
			autocapitalize="off"
			spellcheck="false"
			enterkeyhint="go"
		/>
		<p aria-live="polite">
			{#if said === 'missed'}
				אין רחוב בשם הזה
			{:else if said === 'again'}
				כבר מצאתם את <bdi>{found[0].he}</bdi>
			{:else if said === 'found'}
				<bdi>{found[0].he}</bdi>{found.length > 1 ? ` ועוד ${found.length - 1}` : ''} ·
				{found.reduce((sum, street) => sum + street.km, 0).toFixed(1)} ק״מ
			{/if}
		</p>
		<output for="guess" aria-live="polite">
			{#if tally}
				{km.format(tally.km)}, {percent.format(tally.percent)} מהעיר, {count.format(tally.named)} מתוך
				{count.format(tally.total)} רחובות
			{/if}
		</output>
	</form>
	{#if file}
		<StreetMap {file} named={progress.named} {focus} />
	{/if}
	<small>נתוני הרחובות: עיריית תל אביב-יפו, GIS, שכבת צירי רחוב</small>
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
		flex-basis: 100%;
		margin: 0;
	}

	output {
		flex-basis: 100%;
	}

	small {
		margin-block-start: auto;
		padding: 0.25rem 0.75rem;
		font-size: 0.75rem;
	}

	@media (prefers-reduced-motion: reduce) {
		.missed input {
			outline: 2px solid #c92a2a;
		}
	}
</style>
