<script lang="ts">
	import { onMount } from 'svelte';
	import { asset } from '$app/paths';
	import { guess, loadProgress, newProgress, saveProgress } from '#lib/engine.ts';
	import { remember, showing, start, switchLanguage, t } from '#lib/language.svelte.ts';
	import StreetMap from '#lib/StreetMap.svelte';
	import { en, he } from '#lib/strings.ts';
	import type { StreetFile } from '#lib/streets.ts';
	import Text from '#lib/Text.svelte';
	import { beaconToken, countsVisit } from '#lib/visits.ts';

	let file: StreetFile | undefined = $state.raw();
	let progress = $state.raw(newProgress());
	let text = $state('');
	let box: HTMLInputElement | undefined;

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
		start();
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

	const dismiss = () => {
		document.documentElement.dataset.note = 'dismissed';
		remember('note', 'dismissed');
		box?.focus();
	};
</script>

<svelte:head>
	<title>{t().title}</title>
</svelte:head>

<main>
	<header>
		<h1><Text of={(s) => s.title} /></h1>
		<button type="button" onclick={switchLanguage}>
			{#if showing('he')}<span data-ui="he" lang="en">{he.other_language}</span>{/if}
			{#if showing('en')}<span data-ui="en" lang="he">{en.other_language}</span>{/if}
		</button>
	</header>
	<form onsubmit={submit}>
		<label for="guess" class="hidden"><Text of={(s) => s.street_name} /></label>
		<div class="field">
			<input
				id="guess"
				bind:this={box}
				bind:value={text}
				placeholder=" "
				dir="auto"
				autocomplete="off"
				autocapitalize="off"
				spellcheck="false"
				enterkeyhint="go"
			/>
			<span class="hint" aria-hidden="true"><Text of={(s) => s.street_placeholder} /></span>
		</div>
		<output for="guess" aria-live="polite">
			<Text of={(s) => s.found(progress.named.length)} />
		</output>
	</form>
	<div class="play">
		{#if file}
			<StreetMap {file} named={progress.named} />
		{/if}
		<aside class="note">
			<p><Text of={(s) => s.how_to_play} /></p>
			<button type="button" onclick={dismiss}><Text of={(s) => s.how_to_play_dismiss} /></button>
		</aside>
	</div>
	<small><Text of={(s) => s.data_credit} /></small>
</main>

<style>
	:global(body) {
		margin: 0;
		font-family: system-ui, sans-serif;
	}

	:global(:root[data-note='dismissed']) .note {
		display: none;
	}

	main {
		display: flex;
		flex-direction: column;
		block-size: 100dvh;
	}

	header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
		padding-block: 0.5rem 0;
		padding-inline: 1rem;
	}

	h1 {
		margin: 0;
		font-size: 1.2rem;
	}

	button {
		min-block-size: 48px;
		min-inline-size: 48px;
		font: inherit;
	}

	form {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		padding: 0.75rem 1rem;
	}

	.hidden {
		position: absolute;
		overflow: hidden;
		clip-path: inset(50%);
		inline-size: 1px;
		block-size: 1px;
		white-space: nowrap;
	}

	.field {
		position: relative;
		display: flex;
	}

	input {
		flex: 1;
		min-inline-size: 0;
		min-block-size: 52px;
		padding: 0.5rem;
		font: inherit;
		font-size: 1rem;
	}

	.hint {
		position: absolute;
		inset-block: 0;
		inset-inline-start: calc(0.5rem + 2px);
		display: flex;
		align-items: center;
		color: #5c574d;
		pointer-events: none;
	}

	input:not(:placeholder-shown) + .hint {
		display: none;
	}

	.play {
		position: relative;
		display: flex;
		flex: 1;
		flex-direction: column;
		min-block-size: 0;
	}

	.note {
		position: absolute;
		inset-block-end: 1rem;
		inset-inline: 1rem;
		display: flex;
		flex-direction: column;
		align-items: start;
		gap: 0.5rem;
		padding: 0.75rem 1rem;
		background: white;
		border: 1px solid;
	}

	.note p {
		margin: 0;
	}

	small {
		margin-block-start: auto;
		padding: 0.25rem 1rem;
		font-size: 0.75rem;
	}
</style>
