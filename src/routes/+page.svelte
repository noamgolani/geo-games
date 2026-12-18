<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { asset } from '$app/paths';
	import { guess, loadProgress, newProgress, reveal, saveProgress, score } from '#lib/engine.ts';
	import StreetMap from '#lib/StreetMap.svelte';
	import type { StreetFile } from '#lib/streets.ts';
	import { beaconToken, countsVisit } from '#lib/visits.ts';

	let file: StreetFile | undefined = $state.raw();
	let progress = $state.raw(newProgress());
	let text = $state('');
	let revealQuestion: HTMLDialogElement | undefined = $state.raw();
	let startOverQuestion: HTMLDialogElement | undefined = $state.raw();
	let endedLine: HTMLElement | undefined = $state.raw();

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
		save();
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
	{#if progress.ended}
		<p class="ended" tabindex="-1" bind:this={endedLine}>
			המשחק נגמר · בקו מקווקו: הרחובות שלא מצאתם
		</p>
	{/if}
	{#if file}
		<StreetMap {file} named={progress.named} ended={progress.ended} />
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

	.ended {
		margin: 0;
		padding: 0 0.75rem 0.75rem;
		font-weight: 600;
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
		padding: 0.75rem 0.75rem 0;
	}

	button {
		min-block-size: 3rem;
		min-inline-size: 3rem;
		padding: 0.5rem 1rem;
		font: inherit;
	}

	.confirm {
		color: #fff;
		background: #c8141c;
		border-color: #c8141c;
	}

	dialog {
		max-inline-size: min(24rem, 100vw - 2rem);
		padding: 1.5rem 1rem;
		border: 1px solid;
		border-radius: 2px;
	}

	dialog::backdrop {
		background: rgb(235 228 211 / 78%);
	}

	dialog p {
		line-height: 1.6;
	}

	dialog[open] {
		animation: appear 160ms cubic-bezier(0.2, 0.7, 0.2, 1);
	}

	dialog .actions {
		padding: 0;
	}

	h2 {
		margin-block-start: 0;
		font-size: 1.5rem;
		font-weight: 500;
		line-height: 1.2;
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
		padding: 0.25rem 0.75rem;
		font-size: 0.75rem;
	}
</style>
