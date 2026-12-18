<script lang="ts">
	import '#lib/tokens.css';
	import { onMount, tick } from 'svelte';
	import { asset } from '$app/paths';
	import {
		guess,
		loadProgress,
		matcher,
		newProgress,
		reveal,
		saveProgress,
		score
	} from '#lib/engine.ts';
	import StreetMap from '#lib/StreetMap.svelte';
	import type { Street, StreetFile } from '#lib/streets.ts';
	import { beaconToken, countsVisit } from '#lib/visits.ts';

	let file: StreetFile | undefined = $state.raw();
	let progress = $state.raw(newProgress());
	let text = $state('');
	let revealQuestion: HTMLDialogElement | undefined = $state.raw();
	let startOverQuestion: HTMLDialogElement | undefined = $state.raw();
	let endedLine: HTMLElement | undefined = $state.raw();
	let said: '' | 'found' | 'again' | 'missed' | 'over' = $state('');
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
		said = progress.ended ? 'over' : result.added.length === 0 ? 'again' : 'found';
		if (!progress.ended) focus = result.matched;
	};

	const revealAll = async () => {
		revealQuestion?.close();
		progress = reveal(progress);
		save();
		await tick();
		endedLine?.focus();
	};

	const startOver = () => {
		startOverQuestion?.close();
		progress = newProgress();
		said = '';
		save();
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
			{:else if said === 'over'}
				המשחק נגמר. אפשר להתחיל מחדש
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
	{#if progress.ended}
		<p class="ended" tabindex="-1" bind:this={endedLine}>
			המשחק נגמר · בקו מקווקו: הרחובות שלא מצאתם
		</p>
	{/if}
	{#if file}
		<StreetMap {file} named={progress.named} {focus} ended={progress.ended} />
	{/if}
	<div class="actions">
		{#if !progress.ended}
			<button type="button" disabled={!file} onclick={() => revealQuestion?.showModal()}>
				הצגת כל הרחובות
			</button>
		{/if}
		<button type="button" disabled={!file} onclick={() => startOverQuestion?.showModal()}>
			התחלה מחדש
		</button>
	</div>
	<small>נתוני הרחובות: עיריית תל אביב-יפו, GIS, שכבת צירי רחוב</small>
</main>

<dialog bind:this={revealQuestion} aria-labelledby="reveal-title" aria-describedby="reveal-body">
	<h2 id="reveal-title">להציג את כל הרחובות?</h2>
	<p id="reveal-body">המשחק ייגמר, והתוצאה תישאר {count.format(tally?.named ?? 0)} רחובות.</p>
	<div class="actions">
		<button type="button" onclick={() => revealQuestion?.close()}>ביטול</button>
		<button type="button" class="confirm" onclick={revealAll}>להציג ולסיים</button>
	</div>
</dialog>

<dialog
	bind:this={startOverQuestion}
	aria-labelledby="start-over-title"
	aria-describedby="start-over-body"
>
	<h2 id="start-over-title">להתחיל מחדש?</h2>
	<p id="start-over-body">כל הרחובות שמצאתם יימחקו.</p>
	<div class="actions">
		<button type="button" onclick={() => startOverQuestion?.close()}>ביטול</button>
		<button type="button" class="confirm" onclick={startOver}>למחוק ולהתחיל</button>
	</div>
</dialog>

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

	form p {
		flex-basis: 100%;
		margin: 0;
	}

	output {
		flex-basis: 100%;
	}

	.ended {
		margin: 0;
		padding: 0 var(--space-4) var(--space-3);
		font: var(--type-ended);
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
		padding: var(--space-3) var(--space-4) 0;
	}

	button {
		min-block-size: var(--target);
		min-inline-size: var(--target);
		padding: var(--space-2) var(--space-4);
		background: var(--sheet);
		color: var(--ink);
		border: var(--border-control);
		border-radius: var(--radius);
		font: var(--type-button);
	}

	button:focus-visible {
		outline: var(--focus-ring);
		outline-offset: 2px;
	}

	.confirm {
		background: var(--danger);
		color: var(--sheet);
		border-color: var(--danger);
	}

	dialog {
		max-inline-size: min(24rem, 100vw - 2rem);
		padding: var(--space-5) var(--space-4);
		background: var(--sheet);
		color: var(--ink);
		border: var(--border-rule);
		border-radius: var(--radius);
	}

	dialog::backdrop {
		background: var(--scrim);
	}

	dialog p {
		font: var(--type-body);
	}

	dialog[open] {
		animation: appear var(--duration-dialog) var(--ease);
	}

	dialog .actions {
		padding: 0;
	}

	h2 {
		margin-block-start: 0;
		font: var(--type-dialog-title);
	}

	@keyframes appear {
		from {
			opacity: 0;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		dialog[open] {
			animation: none;
		}
	}

	small {
		margin-block-start: auto;
		padding: var(--space-2) var(--space-4);
		color: var(--ink-muted);
		font: var(--type-credit);
		text-align: center;
	}

	.missed input {
		border: 2px solid var(--danger);
	}

	.missed p {
		color: var(--danger);
		font-weight: 600;
	}
</style>
