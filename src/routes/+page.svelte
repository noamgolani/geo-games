<script lang="ts">
	import '#lib/tokens.css';
	import { onMount, tick } from 'svelte';
	import { asset } from '$app/paths';
	import {
		guess,
		loadProgress,
		matcher,
		type Matcher,
		newProgress,
		reveal,
		saveProgress,
		score
	} from '#lib/engine.ts';
	import { remember, showing, start, switchLanguage, t } from '#lib/language.svelte.ts';
	import { hasLatin } from '#lib/english.ts';
	import StreetMap from '#lib/StreetMap.svelte';
	import { en, he } from '#lib/strings.ts';
	import type { Street, StreetFile } from '#lib/streets.ts';
	import Text from '#lib/Text.svelte';
	import { beaconToken, countsVisit } from '#lib/visits.ts';

	let file: StreetFile | undefined = $state.raw();
	let progress = $state.raw(newProgress());
	let text = $state('');
	let said: '' | 'found' | 'again' | 'missed' | 'over' = $state('');
	let found: Street[] = $state.raw([]);
	let focus: number[] = $state.raw([]);
	let box: HTMLInputElement | undefined = $state();
	let lookup: Matcher | undefined;
	let revealQuestion: HTMLDialogElement | undefined = $state.raw();
	let startOverQuestion: HTMLDialogElement | undefined = $state.raw();
	let endedLine: HTMLElement | undefined = $state.raw();

	const tally = $derived(file && score(file, progress));
	let sharing:
		{ preview: string; download: string; text: string; png: File; native: boolean } | undefined =
		$state();
	let busy = $state(false);
	let copied = $state(false);
	let dialog: HTMLDialogElement | undefined = $state();
	let shareText: HTMLElement | undefined = $state();

	const pictureAlt = (parts: { count: string; unit: string; km: string; percent: string }) =>
		[`${parts.count} ${parts.unit}`, parts.km, parts.percent].join(' · ');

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
		lookup = matcher(loaded);
		file = loaded;
		if (early) apply();
	});

	const shake = () => {
		const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
		const motion = box?.animate(still ? [] : { translate: ['0', '6px', '-6px', '6px', '0'] }, 320);
		if (motion)
			motion.onfinish = () => {
				if (said === 'missed') text = '';
			};
	};

	let early = false;

	const submit = (event: SubmitEvent) => {
		event.preventDefault();
		early = !file;
		apply();
	};

	const apply = () => {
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

	const dismiss = () => {
		document.documentElement.dataset.note = 'dismissed';
		remember('note', 'dismissed');
		box?.focus();
	};

	const sent = async (png: File, message: string) => {
		try {
			await navigator.share({ files: [png], text: message });
			return true;
		} catch (error) {
			return error instanceof DOMException && error.name === 'AbortError';
		}
	};

	const share = async () => {
		if (!file || !tally || sharing || busy) return;
		busy = true;
		try {
			const { picture } = await import('#lib/share.ts');
			const { km, percent, named } = tally;
			const message = t().share_text(km, percent, named, location.origin);
			const rtl = document.documentElement.lang === 'he';
			const plate = {
				title: t().title,
				...t().share_picture(km, percent, named),
				address: location.host,
				dir: rtl ? ('rtl' as const) : ('ltr' as const),
				english: !rtl
			};
			const { svg, png } = await picture(file, progress.named, plate);
			const native = 'canShare' in navigator && navigator.canShare({ files: [png] });
			if (native && (await sent(png, message))) return;
			sharing = { preview: svg, download: URL.createObjectURL(png), text: message, png, native };
			copied = false;
			await tick();
			dialog?.showModal();
		} finally {
			busy = false;
		}
	};

	const shareAgain = async () => {
		if (sharing && (await sent(sharing.png, sharing.text))) dialog?.close();
	};

	const copy = async () => {
		try {
			await navigator.clipboard.writeText(sharing?.text ?? '');
			copied = true;
		} catch {
			if (shareText) getSelection()?.selectAllChildren(shareText);
		}
	};

	const closed = () => {
		if (sharing) URL.revokeObjectURL(sharing.download);
		sharing = undefined;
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
	<form onsubmit={submit} class:missed={said === 'missed'}>
		<label for="guess" class="hidden"><Text of={(s) => s.street_name} /></label>
		<div class="field">
			<input
				id="guess"
				bind:this={box}
				bind:value={text}
				oninput={(event) => {
					if (said === 'missed') said = '';
					if (hasLatin(event.currentTarget.value))
						(globalThis.requestIdleCallback ?? setTimeout)(() => lookup?.english());
				}}
				placeholder=" "
				dir="auto"
				autocomplete="off"
				autocapitalize="off"
				spellcheck="false"
				enterkeyhint="go"
			/>
			<span class="hint" aria-hidden="true"><Text of={(s) => s.street_placeholder} /></span>
		</div>
		<p aria-live="polite">
			{#if said === 'missed'}
				<Text of={(s) => s.missed} />
			{:else if said === 'over'}
				<Text of={(s) => s.over} />
			{:else if said === 'again'}
				<Text of={(s) => s.again} /><bdi>{found[0].he}</bdi>
			{:else if said === 'found'}
				<bdi>{found[0].he}</bdi><Text
					of={(s) =>
						s.found(
							found.length - 1,
							found.reduce((sum, street) => sum + street.km, 0)
						)}
				/>
			{/if}
		</p>
		<output for="guess" aria-live="polite">
			{#if tally}
				<Text of={(s) => s.score(tally.km, tally.percent, tally.named, tally.total)} />
			{/if}
		</output>
	</form>
	<aside class="note">
		<p><Text of={(s) => s.how_to_play} /></p>
		<button type="button" class="primary" onclick={dismiss}>
			<Text of={(s) => s.how_to_play_dismiss} />
		</button>
	</aside>
	{#if progress.ended}
		<p class="ended" tabindex="-1" bind:this={endedLine}><Text of={(s) => s.ended} /></p>
	{/if}
	{#if file}
		<StreetMap {file} named={progress.named} {focus} ended={progress.ended} />
	{/if}
	<div class="actions">
		{#if !progress.ended}
			<button type="button" disabled={!file} onclick={() => revealQuestion?.showModal()}>
				<Text of={(s) => s.reveal} />
			</button>
		{/if}
		<button type="button" disabled={!file} onclick={() => startOverQuestion?.showModal()}>
			<Text of={(s) => s.start_over} />
		</button>
		<button type="button" onclick={share} disabled={!tally} aria-disabled={busy} aria-busy={busy}>
			<Text of={(s) => s.share} />
		</button>
	</div>
	<small><Text of={(s) => s.data_credit} /></small>
</main>

<dialog bind:this={revealQuestion} aria-labelledby="reveal-title" aria-describedby="reveal-body">
	<h2 id="reveal-title"><Text of={(s) => s.reveal_question} /></h2>
	<p id="reveal-body"><Text of={(s) => s.reveal_body(tally?.named ?? 0)} /></p>
	<div class="actions">
		<button type="button" onclick={() => revealQuestion?.close()}>
			<Text of={(s) => s.cancel} />
		</button>
		<button type="button" class="confirm" onclick={revealAll}>
			<Text of={(s) => s.reveal_yes} />
		</button>
	</div>
</dialog>

<dialog
	bind:this={startOverQuestion}
	aria-labelledby="start-over-title"
	aria-describedby="start-over-body"
>
	<h2 id="start-over-title"><Text of={(s) => s.start_over_question} /></h2>
	<p id="start-over-body"><Text of={(s) => s.start_over_body} /></p>
	<div class="actions">
		<button type="button" onclick={() => startOverQuestion?.close()}>
			<Text of={(s) => s.cancel} />
		</button>
		<button type="button" class="confirm" onclick={startOver}>
			<Text of={(s) => s.start_over_yes} />
		</button>
	</div>
</dialog>

<dialog bind:this={dialog} onclose={closed} aria-label={t().share}>
	{#if sharing}
		<img
			src={sharing.preview}
			alt={tally ? pictureAlt(t().share_picture(tally.km, tally.percent, tally.named)) : ''}
		/>
		<p bind:this={shareText} class="text">{sharing.text}</p>
		<p class="copied" aria-live="polite">{copied ? t().copied : ''}</p>
		<div class="actions">
			{#if sharing.native}
				<button type="button" onclick={shareAgain}>{t().share}</button>
			{/if}
			<a href={sharing.download} download="tel-aviv.png">{t().save_picture}</a>
			<button type="button" onclick={copy}>{t().copy_text}</button>
			<button type="button" onclick={() => dialog?.close()}>{t().close}</button>
		</div>
	{/if}
</dialog>

<style>
	:global(body) {
		margin: 0;
		background: var(--paper);
		color: var(--ink);
		font: var(--type-body);
	}

	:global(:root:lang(en) body) {
		font: var(--type-body-latin);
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
		gap: var(--space-2);
		padding: var(--space-2) var(--space-4) 0;
	}

	h1 {
		margin: 0;
		font: var(--type-title);
	}

	button {
		min-block-size: var(--target);
		min-inline-size: var(--target);
		padding-inline: var(--space-4);
		background: var(--sheet);
		color: var(--ink);
		border: var(--border-control);
		border-radius: var(--radius);
		font: var(--type-button);
	}

	button.primary {
		background: var(--ink);
		color: var(--sheet);
	}

	button:focus-visible,
	input:focus-visible {
		outline: var(--focus-ring);
		outline-offset: 2px;
	}

	form {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		padding: var(--space-3) var(--space-4);
		border-block-end: var(--border-control);
		font: var(--type-status);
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
		block-size: var(--field-height);
		padding-inline: var(--space-4);
		background: var(--sheet);
		color: var(--ink);
		border: var(--border-control);
		border-radius: var(--radius);
		font: var(--type-field);
	}

	.hint {
		position: absolute;
		inset-block: 0;
		inset-inline-start: 0;
		display: flex;
		align-items: center;
		padding-inline: var(--space-4);
		color: var(--ink-muted);
		border: var(--border-control);
		border-color: transparent;
		font: var(--type-field);
		pointer-events: none;
	}

	input:not(:placeholder-shown) + .hint {
		display: none;
	}

	form p {
		margin: 0;
	}

	.note {
		display: flex;
		flex-direction: column;
		align-items: start;
		gap: var(--space-3);
		margin: var(--space-3) var(--space-4) 0;
		padding: var(--space-3) var(--space-4);
		background: var(--sheet);
		border: var(--border-rule);
		border-radius: var(--radius);
	}

	.note p {
		margin: 0;
	}

	.ended {
		margin: 0;
		padding: var(--space-3) var(--space-4) 0;
		font: var(--type-ended);
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
		padding: var(--space-3) var(--space-4) 0;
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

	img {
		display: block;
		inline-size: 100%;
		block-size: auto;
		max-block-size: 50dvh;
		object-fit: contain;
	}

	.text {
		margin: var(--space-3) 0 0;
		user-select: text;
	}

	.copied {
		min-block-size: var(--space-5);
		margin: 0;
		font: var(--type-status);
	}

	.actions a {
		display: inline-flex;
		align-items: center;
		min-block-size: var(--target);
		padding-inline: var(--space-4);
		background: var(--sheet);
		color: var(--ink);
		border: var(--border-control);
		border-radius: var(--radius);
		font: var(--type-button);
		text-decoration: none;
	}

	.actions a:focus-visible {
		outline: var(--focus-ring);
		outline-offset: 2px;
	}
</style>
