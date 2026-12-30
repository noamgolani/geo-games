<script lang="ts">
	import '#lib/tokens.css';
	import { onMount, tick } from 'svelte';
	import { asset } from '$app/paths';
	import {
		answer,
		type Beach,
		type Focus,
		guess,
		hasLatin,
		loadProgress,
		matcher,
		type Matcher,
		newProgress,
		progressKey,
		reveal,
		saveProgress,
		score,
		type Street,
		type StreetFile,
		unpack
	} from '#lib/engine.ts';
	import { shake, watchKeyboard } from '#lib/keyboard.ts';
	import { en, he, remember, showing, start, switchLanguage, t } from '#lib/language.svelte.ts';
	import { mover, type Words } from '#lib/moving.svelte.ts';
	import { loadSets, type Neighbourhood, newsOf, reachedBy } from '#lib/reached.svelte.ts';
	import StreetMap from '#lib/StreetMap.svelte';
	import Text from '#lib/Text.svelte';
	import { beaconTokens, countingMisses, startCounting } from '#lib/visits.ts';

	let { data }: { data: { beaches: Beach[] } } = $props();

	let file: StreetFile | undefined = $state.raw();
	let progress = $state.raw(newProgress());
	let otherMode = newProgress(true);
	let text = $state('');
	let said: '' | 'moved' | ReturnType<typeof answer> = $state('');
	let found: Street[] = $state.raw([]);
	let sand: Beach[] = $state.raw([]);
	let apart = $state(false);
	let focus: Focus = $state.raw({ streets: [], beaches: [] });
	let box: HTMLInputElement | undefined = $state();
	let lookup: Matcher | undefined;
	let countMiss: ((typed: string, language: string, mode: string) => void) | undefined =
		$state.raw();
	let revealQuestion: HTMLDialogElement | undefined = $state.raw();
	let startOverQuestion: HTMLDialogElement | undefined = $state.raw();
	let moveQuestion: HTMLDialogElement | undefined = $state.raw();
	let moved: Words | undefined = $state.raw();
	let endedLine: HTMLElement | undefined = $state.raw();
	let typing = $state(false);
	let moment: Record<'half' | 'complete', Neighbourhood[]> | undefined = $state.raw();
	let reachedList: HTMLDialogElement | undefined = $state.raw();

	const namedStreets = $derived(progress.named);
	const beaches = $derived(progress.beaches);
	const unstarted = $derived(progress.named.length === 0 && !progress.ended);
	const growing = $derived(progress.hard && progress.named.length > 0 && !progress.ended);

	const reached = $derived(reachedBy(namedStreets));
	const complete = $derived(reached.filter((set) => set.complete).length);
	const nameOf = (set: Neighbourhood) => (t() === en ? set.en : set.he);
	const stamps = $derived(
		reached.map((set) => ({
			name: nameOf(set),
			label: set.label,
			total: set.total,
			complete: set.complete
		}))
	);
	const rows = $derived([
		{ name: t().reached_beaches, named: beaches.length, total: data.beaches.length },
		...reached.map((set) => ({ name: nameOf(set), named: set.named, total: set.total }))
	]);

	const tally = $derived(file && score(file, progress));
	let sharing:
		{ preview: string; download: string; text: string; png: File; native: boolean } | undefined =
		$state();
	let busy = $state(false);
	let copied = $state(false);
	let dialog: HTMLDialogElement | undefined = $state();
	let shareText: HTMLElement | undefined = $state();

	const pictureAlt = (parts: { count: string; unit: string; km: string; percent: string }) =>
		[
			`${parts.count} ${parts.unit}`,
			parts.km,
			parts.percent,
			...(complete > 0 ? [t().share_neighbourhoods(complete)] : []),
			...(beaches.length > 0 ? [t().share_beaches(beaches.length, data.beaches.length)] : [])
		].join(' · ');

	const word = (words: Words | undefined) => (t() === en ? words?.en : words?.he);

	const readSaved = (key: string) => {
		try {
			return localStorage.getItem(key);
		} catch {
			return null;
		}
	};

	const save = () => {
		remember(progressKey(progress.hard), saveProgress(progress));
	};

	const whenIdle = (work: () => void) => (globalThis.requestIdleCallback ?? setTimeout)(work);

	const prepareHardMode = () => {
		if (progress.hard) whenIdle(() => lookup?.touch());
	};

	onMount(() =>
		watchKeyboard((open) => {
			typing = open;
		})
	);

	onMount(async () => {
		start();
		moving.take();
		const token = beaconTokens.get(location.hostname);
		if (token) {
			const beacon = document.createElement('script');
			beacon.src = 'https://static.cloudflareinsights.com/beacon.min.js';
			beacon.dataset.cfBeacon = JSON.stringify({ token });
			document.body.append(beacon);
		}
		if (countingMisses) countMiss = startCounting(readSaved('note-misses') === 'dismissed');
		const response = await fetch(asset('streets.json'));
		const loaded = unpack(await response.json());
		file = loaded;
		const hard = readSaved('mode') === 'hard';
		progress = saved(hard) ?? newProgress(hard);
		otherMode = saved(!hard) ?? newProgress(!hard);
		lookup = matcher(loaded, data.beaches);
		if (early) apply();
		prepareHardMode();
		void moving.open();
	});

	let early = false;

	const submit = (event: SubmitEvent) => {
		event.preventDefault();
		early = !file;
		apply();
	};

	const apply = () => {
		if (!file || !lookup || text.trim() === '') return;
		const result = guess(lookup, progress, text);
		moment = undefined;
		box?.focus();
		const isNew = result.added.length > 0 || result.beaches.added.length > 0;
		apart = result.apart.length > 0;
		said = answer(result);
		if (said === 'apart') {
			text = '';
			return;
		}
		if (said === 'missed') {
			shake(box, () => {
				if (said === 'missed') text = '';
			});
			if (countMiss) {
				const typed = text;
				whenIdle(() =>
					countMiss?.(typed, document.documentElement.lang, progress.hard ? 'hard' : 'normal')
				);
			}
			return;
		}
		text = '';
		moment = newsOf(progress.named, result.added);
		progress = result.progress;
		if (isNew) save();
		found = file.streets.filter((street) => result.matched.includes(street.code));
		const shore = isNew ? result.beaches.added : result.beaches.matched;
		sand = data.beaches.filter((beach) => shore.includes(beach.code));
		if (!progress.ended)
			focus = {
				streets: result.matched,
				beaches: result.beaches.matched,
				stamps: moment?.complete.map((set) => set.label)
			};
	};

	const revealAll = async () => {
		revealQuestion?.close();
		progress = reveal(progress);
		moment = undefined;
		save();
		await tick();
		endedLine?.focus();
	};

	const startOver = () => {
		startOverQuestion?.close();
		progress = newProgress(progress.hard);
		said = '';
		moment = undefined;
		save();
	};

	const switchMode = () => {
		[progress, otherMode] = [otherMode, progress];
		said = '';
		moment = undefined;
		focus = { streets: [], beaches: [] };
		remember('mode', progress.hard ? 'hard' : 'normal');
		prepareHardMode();
	};

	const say = (words: Words, run?: typeof progress) => {
		if (run) {
			if (run.hard !== progress.hard) switchMode();
			progress = run;
			moment = undefined;
			focus = { streets: [], beaches: [] };
			save();
		}
		moved = words;
		said = 'moved';
	};

	const saved = (hard: boolean, kept = readSaved(progressKey(hard))) =>
		file && kept !== null ? loadProgress(file, kept, hard, data.beaches) : undefined;

	const moving = mover(() => ({ lookup, shown: progress, other: otherMode, saved }), say);

	$effect(() => {
		if (!moving.question) moveQuestion?.close();
		else if (!moveQuestion?.open) moveQuestion?.showModal();
	});

	const dismiss = () => {
		document.documentElement.dataset.note = 'dismissed';
		remember('note', 'dismissed');
		if (countMiss) remember('note-misses', 'dismissed');
		box?.focus();
	};

	const share = async () => {
		if (!file || !tally || sharing || busy) return;
		busy = true;
		try {
			const [{ picture }] = await Promise.all([import('#lib/share.ts'), loadSets(file)]);
			const { km, percent, named } = tally;
			const message = t().share_text(
				km,
				percent,
				named,
				location.origin,
				progress.hard,
				beaches.length
			);
			const rtl = document.documentElement.lang === 'he';
			const plate = {
				title: t().title,
				...t().share_picture(km, percent, named, progress.hard),
				beaches: { named: beaches.length, total: data.beaches.length, codes: beaches },
				neighbourhoods: complete,
				address: location.host,
				dir: rtl ? ('rtl' as const) : ('ltr' as const),
				english: !rtl
			};
			const { svg, png } = await picture(file, progress.named, plate);
			const native = 'canShare' in navigator && navigator.canShare({ files: [png] });
			sharing = { preview: svg, download: URL.createObjectURL(png), text: message, png, native };
			copied = false;
			await tick();
			dialog?.showModal();
		} finally {
			busy = false;
		}
	};

	const sendPicture = async () => {
		if (!sharing) return;
		try {
			await navigator.share({ files: [sharing.png], text: sharing.text });
			dialog?.close();
		} catch {}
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

<svelte:window onhashchange={moving.take} />

<main>
	<header>
		<div class="title">
			<h1><Text of={(s) => s.title} /></h1>
			<label class="mode">
				<input type="checkbox" disabled={!file} checked={progress.hard} onchange={switchMode} />
				<Text of={(s) => s.hard_mode} />
			</label>
			<button type="button" class="link" onclick={switchLanguage}>
				{#if showing('he')}<span data-ui="he" lang="en">{he.other_language}</span>{/if}
				{#if showing('en')}<span data-ui="en" lang="he">{en.other_language}</span>{/if}
			</button>
		</div>
		<form onsubmit={submit} class:missed={said === 'missed'}>
			<label for="guess" class="hidden"><Text of={(s) => s.street_name} /></label>
			<div class="field">
				<input
					id="guess"
					bind:this={box}
					bind:value={text}
					oninput={(event) => {
						if (said === 'missed') said = '';
						if (hasLatin(event.currentTarget.value)) whenIdle(() => lookup?.english());
					}}
					placeholder=" "
					aria-describedby={growing ? 'hint' : undefined}
					dir="auto"
					autocomplete="off"
					autocapitalize="off"
					spellcheck="false"
					enterkeyhint="go"
				/>
				<span id="hint" class="hint" aria-hidden="true">
					<Text of={(s) => (growing ? s.hard_placeholder : s.street_placeholder)} />
				</span>
			</div>
			<p aria-live="polite">
				{#if said === 'missed'}
					<Text of={(s) => s.missed} />
				{:else if said === 'apart'}
					<Text of={(s) => s.apart} />
				{:else if said === 'over'}
					<Text of={(s) => s.over} />
				{:else if said === 'again'}
					<Text of={(s) => s.again} /><bdi>
						{found[0] ? t().name(found[0]) : t().beach(sand[0])}
					</bdi>
				{:else if said === 'beach'}
					<bdi>{t().beach(sand[0])}</bdi><Text
						of={(s) =>
							apart
								? s.beach_apart(sand.length - 1)
								: s.found_beach(sand.length - 1, beaches.length, data.beaches.length)}
					/>
				{:else if said === 'found'}
					<bdi>{t().name(found[0])}</bdi><Text
						of={(s) =>
							s.found(
								found.length - 1,
								found.reduce((sum, street) => sum + street.km, 0)
							)}
					/>{#if sand[0]}<Text of={(s) => s.also_beach} /><bdi>{t().beach(sand[0])}</bdi><Text
							of={(s) => s.more_beaches(sand.length - 1)}
						/>{/if}
				{:else if said === 'moved'}
					{word(moved)}
				{:else if progress.hard && unstarted}
					<Text of={(s) => s.hard_start} />
				{/if}
			</p>
		</form>
		<output for="guess" class="hidden" aria-live="polite">
			{#if tally}
				<Text of={(s) => s.score(tally.km, tally.percent, tally.named, tally.total)} />
			{/if}
		</output>
		{#if tally}
			<div class="score">
				{#each t().score_cells(tally.km, tally.percent, tally.named, tally.total) as [figure, unit] (unit)}
					<p aria-hidden="true">
						<span class="figure">{figure}</span><span class="unit">{unit}</span>
					</p>
				{/each}
				{#if reached.length > 0 || beaches.length > 0}
					<button
						type="button"
						class="reached"
						aria-label={t().reached}
						aria-haspopup="dialog"
						onclick={() => reachedList?.showModal()}
					>
						<svg viewBox="0 0 24 24" aria-hidden="true">
							<path d="M4 6h2M4 12h2M4 18h2M10 6h10M10 12h10M10 18h6" />
						</svg>
					</button>
				{/if}
			</div>
		{/if}
		<div class="moment" aria-live="polite">
			{#key moment}
				{#if moment?.complete[0]}
					<div class="plaque">
						{#if moment.complete.length === 1}
							<p class="plaque-name">{nameOf(moment.complete[0])}</p>
							<p>{t().all_streets(moment.complete[0].total)}</p>
						{:else}
							<p class="plaque-name">{t().neighbourhoods_complete(moment.complete.length)}</p>
							<p>
								{#each moment.complete.slice(0, 3) as set, index (set.code)}
									{index > 0 ? ' · ' : ''}<bdi>{nameOf(set)}</bdi>
								{/each}
								{t().more_beaches(moment.complete.length - 3)}
							</p>
						{/if}
					</div>
				{/if}
				{#each moment?.half ?? [] as set (set.code)}
					<p class="hidden"><bdi>{nameOf(set)}</bdi> {t().reached_streets(set.named, set.total)}</p>
				{/each}
			{/key}
		</div>
	</header>
	{#if file}
		<StreetMap
			{file}
			named={namedStreets}
			{beaches}
			{focus}
			{stamps}
			ended={progress.ended}
			onidle={() => whenIdle(() => file && loadSets(file))}
		/>
	{/if}
	<footer class:typing>
		<aside class="note">
			<p><Text of={(s) => s.how_to_play} /></p>
			{#if countMiss}
				<p><Text of={(s) => s.misses_note} /></p>
			{/if}
			<button type="button" class="link" onclick={dismiss}>
				<Text of={(s) => s.how_to_play_dismiss} />
			</button>
		</aside>
		{#if progress.ended}
			<p class="ended" tabindex="-1" bind:this={endedLine}><Text of={(s) => s.ended} /></p>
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
			<button
				type="button"
				class="primary"
				onclick={share}
				disabled={!tally}
				aria-disabled={busy}
				aria-busy={busy}
			>
				<Text of={(s) => s.share} />
			</button>
		</div>
		<small><Text of={(s) => s.data_credit} /></small>
	</footer>
</main>

<dialog bind:this={revealQuestion} aria-labelledby="reveal-title" aria-describedby="reveal-body">
	<h2 id="reveal-title"><Text of={(s) => s.reveal_question} /></h2>
	<p id="reveal-body"><Text of={(s) => s.reveal_body(tally?.named ?? 0)} /></p>
	<button type="button" class="confirm" onclick={revealAll}>
		<Text of={(s) => s.reveal_yes} />
	</button>
	<button type="button" autofocus onclick={() => revealQuestion?.close()}>
		<Text of={(s) => s.cancel} />
	</button>
</dialog>

<dialog
	bind:this={startOverQuestion}
	aria-labelledby="start-over-title"
	aria-describedby="start-over-body"
>
	<h2 id="start-over-title"><Text of={(s) => s.start_over_question} /></h2>
	<p id="start-over-body"><Text of={(s) => s.start_over_body} /></p>
	<button type="button" class="confirm" onclick={startOver}>
		<Text of={(s) => s.start_over_yes} />
	</button>
	<button type="button" autofocus onclick={() => startOverQuestion?.close()}>
		<Text of={(s) => s.cancel} />
	</button>
</dialog>

<dialog
	bind:this={moveQuestion}
	onclose={moving.close}
	aria-labelledby="move-title"
	aria-describedby="move-body"
>
	<h2 id="move-title">{word(moving.question?.title)}</h2>
	<p id="move-body" aria-live="polite">{word(moving.question?.body)}</p>
	{#each moving.question?.choices ?? [] as { label, danger, act } (label.en)}
		<button type="button" class:confirm={danger} onclick={act}>{word(label)}</button>
	{/each}
	<button type="button" autofocus onclick={moving.close}>
		{word(moving.question?.close)}
	</button>
</dialog>

<dialog class="sets" bind:this={reachedList} aria-labelledby="reached-title">
	<div class="sets-top">
		<h2 id="reached-title">{t().reached}</h2>
		<button type="button" class="link" onclick={() => reachedList?.close()}>
			{t().close}
		</button>
	</div>
	<p>{t().reached_rule}</p>
	<ul>
		{#each rows as { name, named, total } (name)}
			<li class:partial={named < total} style:--share="{(named / total) * 100}%">
				<bdi>{name}</bdi>
				<span class="count">{t().reached_count(named, total)}</span>
			</li>
		{/each}
	</ul>
</dialog>

<dialog bind:this={dialog} onclose={closed} aria-label={t().share}>
	{#if sharing}
		<img
			src={sharing.preview}
			alt={tally
				? pictureAlt(t().share_picture(tally.km, tally.percent, tally.named, progress.hard))
				: ''}
		/>
		<p bind:this={shareText} class="text">{sharing.text}</p>
		<p class="copied" aria-live="polite">{copied ? t().copied : ''}</p>
		<div class="actions">
			{#if sharing.native}
				<button type="button" onclick={sendPicture}>{t().share}</button>
			{/if}
			<a href={sharing.download} download="tel-aviv.png">{t().save_picture}</a>
			<button type="button" onclick={copy}>{t().copy_text}</button>
			<button type="button" onclick={() => dialog?.close()}>{t().close}</button>
		</div>
		<button
			type="button"
			class="link move"
			onclick={() => {
				dialog?.close();
				void moving.send();
			}}
		>
			{t().move}
		</button>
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

	header,
	footer {
		padding-inline: max(var(--space-4), env(safe-area-inset-left), env(safe-area-inset-right));
		background: var(--paper);
	}

	header {
		position: relative;
		padding-block-start: calc(var(--space-2) + env(safe-area-inset-top));
		border-block-end: var(--border-control);
	}

	.title {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-2);
	}

	h1 {
		margin: 0;
		font: var(--type-title);
	}

	button {
		min-block-size: var(--target);
		min-inline-size: var(--target);
		padding-inline: var(--space-3);
		background: var(--sheet);
		color: var(--ink);
		border: var(--border-control);
		border-radius: var(--radius);
		font: var(--type-button);
		cursor: pointer;
	}

	button:disabled {
		color: var(--ink-muted);
		border-color: var(--ink-muted);
		cursor: default;
	}

	.link {
		margin-inline-end: calc(-1 * var(--space-2));
		padding-inline: var(--space-2);
		background: none;
		border: 0;
		text-decoration: underline;
		text-decoration-thickness: 1px;
		text-underline-offset: 4px;
	}

	button:focus-visible,
	.ended:focus-visible {
		outline: var(--focus-ring);
		outline-offset: 2px;
	}

	form {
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

	:where(.field) input {
		flex: 1;
		box-sizing: border-box;
		min-inline-size: 0;
		block-size: var(--field-height);
		margin: 0;
		padding-inline: var(--space-4);
		background: var(--sheet);
		color: var(--ink);
		border: var(--border-control);
		border-radius: var(--radius);
		font: var(--type-field);
	}

	:where(.field) input:focus-visible {
		outline: 1px solid var(--ink);
		outline-offset: 0;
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
		min-block-size: var(--space-6);
		box-sizing: border-box;
		margin: 0;
		padding-block: var(--space-1);
		color: var(--ink-muted);
	}

	form bdi {
		color: var(--ink);
		font-weight: 600;
	}

	.missed input {
		border: 2px solid var(--danger);
		outline-color: var(--danger);
	}

	.missed p {
		color: var(--danger);
		font-weight: 600;
	}

	.score {
		display: grid;
		grid-template-columns: 1fr 1fr 1.35fr;
		margin-inline: calc(-1 * var(--space-4));
		border-block-start: var(--border-rule);
	}

	.score p {
		display: flex;
		flex-direction: column;
		margin: 0;
		padding: var(--space-2) var(--space-4);
	}

	.score p + p {
		border-inline-start: var(--border-rule);
	}

	.score p:nth-of-type(3) {
		grid-area: 1 / 3;
	}

	.reached {
		grid-area: 1 / 3;
		display: flex;
		justify-content: flex-end;
		padding: var(--space-3) var(--space-4);
		background: none;
		border: 0;
		border-radius: 0;
	}

	.reached:focus-visible {
		outline-offset: -3px;
	}

	.reached svg {
		inline-size: 20px;
		block-size: 20px;
		fill: none;
		stroke: var(--ink);
		stroke-width: 1.6;
		stroke-linecap: round;
	}

	:global(:root:lang(he)) .reached svg {
		transform: scaleX(-1);
	}

	.moment {
		position: absolute;
		z-index: 1;
		inset-block-start: calc(100% + var(--space-3));
		inset-inline: var(--space-4);
		display: flex;
		justify-content: center;
		pointer-events: none;
	}

	.plaque {
		padding: var(--space-3) var(--space-5);
		background: var(--paper);
		border: 2px solid var(--ink);
		outline: var(--border-rule);
		outline-offset: -6px;
		text-align: center;
		animation: moment var(--duration-moment) var(--ease) both;
	}

	.plaque p {
		margin: 0;
		color: var(--ink-muted);
		font: var(--type-status);
	}

	.plaque .plaque-name {
		color: var(--ink);
		font: var(--type-ended);
	}

	.figure {
		font: var(--type-figure);
	}

	.unit {
		color: var(--ink-muted);
		font: var(--type-unit);
	}

	footer {
		position: relative;
		margin-block-start: auto;
		padding-block: var(--space-3) max(var(--space-2), env(safe-area-inset-bottom));
		border-block-start: var(--border-control);
	}

	.typing {
		display: none;
	}

	.note {
		position: absolute;
		inset-block-end: calc(100% + var(--space-3));
		inset-inline: var(--space-4);
		padding: var(--space-3) var(--space-4) var(--space-1);
		background: var(--sheet);
		border: var(--border-rule);
		border-radius: var(--radius);
	}

	.note p {
		margin: 0;
	}

	.note p + p {
		margin-block-start: var(--space-2);
	}

	.note .link {
		display: block;
		margin-inline-start: auto;
	}

	.ended {
		margin: 0 0 var(--space-3);
		font: var(--type-ended);
	}

	.actions {
		display: flex;
		gap: var(--space-2);
	}

	dialog .actions {
		flex-wrap: wrap;
	}

	.actions button {
		flex: 1 1 auto;
	}

	footer .actions button {
		padding-inline: var(--space-2);
	}

	.mode {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		min-block-size: var(--target);
		margin-inline-start: auto;
		font: var(--type-button);
		white-space: nowrap;
		cursor: pointer;
	}

	.mode input {
		flex: none;
		inline-size: var(--space-4);
		block-size: var(--space-4);
		margin: 0;
		accent-color: var(--ink);
		cursor: inherit;
	}

	.mode input:focus-visible {
		outline: none;
	}

	.mode:has(:focus-visible) {
		outline: var(--focus-ring);
		outline-offset: 2px;
	}

	.mode:has(:disabled) {
		color: var(--ink-muted);
		cursor: default;
	}

	.primary {
		background: var(--ink);
		color: var(--sheet);
	}

	.confirm {
		background: var(--danger);
		color: var(--sheet);
		border-color: var(--danger);
	}

	small {
		display: block;
		margin-block-start: var(--space-2);
		color: var(--ink-muted);
		font: var(--type-credit);
		text-align: center;
	}

	dialog {
		box-sizing: border-box;
		inline-size: 100%;
		max-inline-size: 100%;
		margin: auto 0 0;
		padding: var(--space-5) var(--space-4) max(var(--space-5), env(safe-area-inset-bottom));
		background: var(--sheet);
		color: var(--ink);
		border: 0;
		border-block-start: var(--border-control);
	}

	dialog[open] {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 0 var(--space-2);
	}

	dialog > :not(button),
	dialog > button:first-of-type:nth-last-of-type(odd) {
		grid-column: 1 / -1;
	}

	dialog > button:first-of-type:nth-last-of-type(3) {
		margin-block-end: var(--space-2);
	}

	dialog::backdrop {
		background: var(--scrim);
	}

	dialog p {
		margin: 0 0 var(--space-5);
	}

	dialog[open],
	dialog[open]::backdrop {
		animation: appear var(--duration-dialog) var(--ease);
	}

	h2 {
		margin: 0 0 var(--space-2);
		font: var(--type-dialog-title);
	}

	.sets {
		padding-block-start: 0;
	}

	.sets p {
		margin-block-end: var(--space-3);
		color: var(--ink-muted);
	}

	.sets-top {
		position: sticky;
		z-index: 1;
		inset-block-start: 0;
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding-block: var(--space-3) var(--space-1);
		background: var(--sheet);
	}

	.sets-top h2 {
		margin: 0;
	}

	ul {
		margin: 0;
		padding: 0;
		list-style: none;
	}

	li {
		position: relative;
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: var(--space-4);
		padding-block: var(--space-3) var(--space-2);
		border-block-end: 1px solid var(--street-unnamed);
		font: var(--type-title);
	}

	li::after {
		content: '';
		position: absolute;
		inset-block-end: -2px;
		inset-inline-start: 0;
		inline-size: var(--share);
		block-size: 3px;
		background: var(--ink);
	}

	.partial {
		color: var(--ink-muted);
	}

	.count {
		flex: none;
		font: var(--type-status);
	}

	@keyframes moment {
		from,
		to {
			visibility: hidden;
			opacity: 0;
		}

		5%,
		95% {
			visibility: visible;
			opacity: 1;
		}
	}

	@keyframes appear {
		from {
			opacity: 0;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		dialog[open],
		dialog[open]::backdrop,
		.plaque {
			animation: none;
		}
	}

	@media (hover: hover) {
		.reached:hover {
			box-shadow: inset 0 -3px var(--ink);
		}

		button:not(.confirm, .link, .reached, :disabled):hover {
			background: var(--paper);
		}

		.link:hover {
			text-decoration-thickness: 2px;
		}
	}

	@media (orientation: landscape) and (min-width: 640px) {
		main {
			position: relative;
			display: grid;
			grid-template-rows: auto auto 1fr;
			grid-template-columns: var(--panel) 1fr;
		}

		main > :global(.map) {
			grid-row: 1 / -1;
			grid-column: 2;
			border-inline-start: var(--border-control);
		}

		footer {
			position: static;
			grid-row: 2;
			border-block: 0 var(--border-control);
		}

		header {
			position: static;
		}

		.moment {
			inset-block-start: var(--space-4);
			inset-inline: calc(var(--panel) + var(--space-4)) var(--space-4);
		}

		.note {
			inset-block-end: var(--space-4);
			inset-inline: calc(var(--panel) + var(--space-4)) auto;
			inline-size: calc(var(--panel) - 2 * var(--space-4));
		}

		dialog {
			inline-size: var(--panel);
			margin-inline: 0 auto;
			border-inline-end: var(--border-control);
		}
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

	.move {
		justify-self: center;
		margin: var(--space-2) 0 0;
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
