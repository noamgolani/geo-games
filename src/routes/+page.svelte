<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { asset } from '$app/paths';
	import { guess, loadProgress, matcher, newProgress, saveProgress, score } from '#lib/engine.ts';
	import { remember, showing, start, switchLanguage, t } from '#lib/language.svelte.ts';
	import StreetMap from '#lib/StreetMap.svelte';
	import { en, he } from '#lib/strings.ts';
	import type { Street, StreetFile } from '#lib/streets.ts';
	import Text from '#lib/Text.svelte';
	import { beaconToken, countsVisit } from '#lib/visits.ts';

	let file: StreetFile | undefined = $state.raw();
	let progress = $state.raw(newProgress());
	let text = $state('');
	let said: '' | 'found' | 'again' | 'missed' = $state('');
	let found: Street[] = $state.raw([]);
	let focus: number[] = $state.raw([]);
	let box: HTMLInputElement | undefined = $state();
	const lookup = $derived(file && matcher(file));

	const tally = $derived(file && score(file, progress));
	let sharing:
		{ preview: string; download: string; text: string; png: File; native: boolean } | undefined =
		$state();
	let busy = $state(false);
	let copied = $state(false);
	let dialog: HTMLDialogElement | undefined = $state();
	let shareText: HTMLElement | undefined = $state();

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
			const rtl = document.documentElement.dir === 'rtl';
			const lines = t().share_picture(km, percent, named);
			const { svg, png } = await picture(file, progress.named, lines, rtl);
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
				oninput={() => {
					if (said === 'missed') said = '';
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
		<button type="button" onclick={dismiss}><Text of={(s) => s.how_to_play_dismiss} /></button>
	</aside>
	{#if file}
		<StreetMap {file} named={progress.named} {focus} />
	{/if}
	<footer>
		<button type="button" onclick={share} disabled={!tally} aria-disabled={busy} aria-busy={busy}>
			<Text of={(s) => s.share} />
		</button>
		<small><Text of={(s) => s.data_credit} /></small>
	</footer>
</main>

<dialog bind:this={dialog} onclose={closed} aria-label={t().share}>
	{#if sharing}
		<img
			src={sharing.preview}
			alt={tally ? t().share_picture(tally.km, tally.percent, tally.named).join(' · ') : ''}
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

	.note {
		display: flex;
		flex-direction: column;
		align-items: start;
		gap: 0.5rem;
		margin-block: 0 0.75rem;
		margin-inline: 1rem;
		padding: 0.75rem 1rem;
		background: white;
		border: 1px solid;
	}

	.note p {
		margin: 0;
	}

	form p {
		margin: 0;
	}

	footer {
		display: flex;
		align-items: center;
		gap: 0.75rem;
		margin-block-start: auto;
		padding: 0.5rem 1rem;
	}

	small {
		font-size: 0.75rem;
	}

	dialog {
		max-inline-size: min(28rem, calc(100% - 2rem));
		max-block-size: calc(100% - 2rem);
		padding: 1rem;
	}

	img {
		display: block;
		inline-size: 100%;
		block-size: auto;
		max-block-size: 50dvh;
		object-fit: contain;
	}

	.text {
		user-select: text;
	}

	.copied {
		min-block-size: 1.5em;
		margin: 0;
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
	}

	.actions a {
		display: inline-flex;
		align-items: center;
		min-block-size: 48px;
		padding-inline: 0.75rem;
		border: 1px solid;
		color: inherit;
	}

	@media (prefers-reduced-motion: reduce) {
		.missed input {
			outline: 2px solid #c92a2a;
		}
	}
</style>
