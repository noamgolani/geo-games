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
		saveProgress,
		score,
		type Street,
		type StreetFile,
		unpack,
		unpackBeaches
	} from '#lib/engine.ts';
	import { shake, watchKeyboard } from '#lib/keyboard.ts';
	import { en, he, remember, showing, start, switchLanguage, t } from '#lib/language.svelte.ts';
	import { firstUse, mover, type Words } from '#lib/moving.svelte.ts';
	import { loadSets, type Neighbourhood, newsOf, reachedBy } from '#lib/reached.svelte.ts';
	import StreetMap, { fetchAreas, startMapLibrary } from '#lib/StreetMap.svelte';
	import Text from '#lib/Text.svelte';
	import { beaconTokens, countingMisses, missesNote, startCounting } from '#lib/visits.ts';

	type Panel = ReturnType<typeof import('#lib/Dialogs.svelte').default>;

	let { data }: { data: { beaches: string } } = $props();

	const allBeaches = $derived(unpackBeaches(data.beaches));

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
	let startOverQuestion: HTMLDialogElement | undefined = $state.raw();
	let moved: Words | undefined = $state.raw();
	let typing = $state(0);
	let pannedBy = $state(0);
	let moment: Record<'half' | 'complete', Neighbourhood[]> | undefined = $state.raw();
	let border: [number, number][][] | undefined = $state.raw();
	let areas: Awaited<ReturnType<typeof fetchAreas>> = $state.raw();

	const namedStreets = $derived(progress.named);
	const beaches = $derived(progress.beaches);
	const unstarted = $derived(progress.named.length === 0);
	const growing = $derived(progress.hard && !unstarted);

	const reached = $derived(reachedBy(namedStreets));
	const complete = $derived(reached.filter((set) => set.complete));
	const nameOf = (set: Neighbourhood) => (t() === en ? set.en : set.he);
	const stamps = $derived(
		complete.map((set) => ({
			code: set.code,
			name: nameOf(set),
			label: set.label,
			total: set.total
		}))
	);

	const tally = $derived(file && score(file, progress));
	let busy = $state(false);
	let panel: Panel | undefined = $state.raw();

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
		watchKeyboard((height, top) => {
			if (height > 0 && height < (typing || Infinity)) focus = { ...focus, quiet: true };
			typing = height;
			pannedBy = top;
		})
	);

	onMount(async () => {
		start();
		addEventListener('recover', (event) => moving.leave(event, panel !== undefined));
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
		const packed = await response.json();
		startMapLibrary();
		const loaded = unpack(packed);
		file = loaded;
		const hard = readSaved('mode') === 'hard';
		progress = saved(hard) ?? newProgress(hard);
		otherMode = saved(!hard) ?? newProgress(!hard);
		lookup = matcher(loaded, allBeaches);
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
			if (countingMisses && countMiss) {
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
		if (isNew) {
			save();
			if (document.documentElement.dataset.note !== 'dismissed') closeNote();
		}
		found = file.streets.filter((street) => result.matched.includes(street.code));
		const shore = isNew ? result.beaches.added : result.beaches.matched;
		sand = allBeaches.filter((beach) => shore.includes(beach.code));
		focus = {
			streets: result.matched,
			beaches: result.beaches.matched,
			added: { streets: result.added, beaches: result.beaches.added },
			stamps: moment?.complete.map((set) => set.label)
		};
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
		file && kept !== null ? loadProgress(file, kept, hard, allBeaches) : undefined;

	const moving = mover(() => ({ lookup, shown: progress, other: otherMode, saved }), say);

	const notLoaded = () => {
		say({ he: 'הטעינה נכשלה. נסו שוב', en: 'That did not load. Try again' });
	};

	const dialogs = firstUse(() => import('#lib/Dialogs.svelte'), notLoaded);

	const picturing = firstUse(() => import('#lib/share.ts'), notLoaded);

	const locating = firstUse(async () => {
		const { locator } = await import('#lib/here.svelte.ts');
		return locator(
			() => border ?? [],
			(line) => {
				if (line) say(line);
				else if (said === 'moved') said = '';
			}
		);
	}, notLoaded);

	const openPanel = async () => {
		await dialogs.use();
		await tick();
		return panel;
	};

	let wanted = false;

	const locate = async () => {
		if (locating.ready) {
			locating.ready.toggle();
			return;
		}
		wanted = !wanted;
		const here = await locating.use();
		if (!here) wanted = false;
		else if (!document.hidden && wanted !== here.on) here.toggle();
	};

	const openFree = async () => {
		const shown = await openPanel();
		return moving.question ? undefined : shown;
	};

	const openList = async () => {
		(await openFree())?.list();
		areas ??= await fetchAreas();
	};

	const ask = () => {
		if (moving.question) void openPanel();
	};

	$effect(ask);

	const closeNote = () => {
		document.documentElement.dataset.note = 'dismissed';
		remember('note', 'dismissed');
		if (countingMisses && countMiss) remember('note-misses', 'dismissed');
	};

	const dismiss = () => {
		closeNote();
		box?.focus();
	};

	const share = async () => {
		if (!file || !tally || busy) return;
		busy = true;
		try {
			const [shown, drawing] = await Promise.all([openFree(), picturing.use(), loadSets(file)]);
			if (!shown || !drawing) return;
			await shown.share(
				await drawing.picture(file, progress, {
					...tally,
					shore: allBeaches.length,
					neighbourhoods: complete.map(({ code }) => code),
					english: t() === en
				})
			);
		} finally {
			busy = false;
		}
	};
</script>

<svelte:head>
	<title>{t().title}</title>
</svelte:head>

<svelte:window onhashchange={moving.take} ononline={ask} />

<svelte:document onvisibilitychange={() => locating.ready?.stop()} />

<main
	class:typing={typing > 0}
	style:block-size={typing ? `${typing}px` : undefined}
	style:translate={typing ? `0 ${pannedBy}px` : undefined}
>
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
					name="search"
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
			<div class="strip">
				<p aria-live="polite">
					{#if said === 'missed'}
						<Text of={(s) => s.missed} />
					{:else if said === 'apart'}
						<Text of={(s) => s.apart} />
					{:else if said === 'again'}
						<Text of={(s) => s.again} /><bdi>
							{found[0] ? t().name(found[0]) : t().beach(sand[0])}
						</bdi>
					{:else if said === 'beach'}
						<bdi>{t().beach(sand[0])}</bdi><Text
							of={(s) =>
								apart
									? s.beach_apart(sand.length - 1)
									: s.found_beach(sand.length - 1, beaches.length, allBeaches.length)}
						/>
					{:else if said === 'found'}
						<bdi>{t().name(found[0])}</bdi><Text
							of={(s) =>
								s.found(
									found.length - 1,
									found.reduce((sum, street) => sum + street.km, 0)
								)}
						/>{#if sand[0]}<Text of={(s) => s.also_beach} /><bdi>
								{t().beach(sand[0], true)}
							</bdi><Text of={(s) => s.more_beaches(sand.length - 1)} />{/if}
					{:else if said === 'moved'}
						{word(moved)}
					{:else if progress.hard && unstarted}
						<Text of={(s) => s.hard_start} />
					{/if}
				</p>
				{#if tally}
					{#each t()
						.score_cells(tally.km, tally.percent, tally.named, tally.total)
						.slice(1, 2) as [figure, unit] (unit)}
						<span class="share" aria-hidden="true">
							<bdi>{figure}</bdi><span>&nbsp;{unit}</span>
						</span>
					{/each}
				{/if}
			</div>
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
						onclick={openList}
					>
						<svg viewBox="0 0 24 24" aria-hidden="true">
							<path d="M4 6h2M4 12h2M4 18h2M10 6h10M10 12h10M10 18h6" />
						</svg>
					</button>
				{/if}
			</div>
		{/if}
		{#if border}
			<button
				type="button"
				class="here"
				dir="ltr"
				aria-label={t().here}
				aria-pressed={locating.ready?.on ?? false}
				onclick={locate}
			>
				<svg viewBox="0 0 24 24" aria-hidden="true">
					<circle cx="12" cy="12" r="6" />
					<path d="M12 2v4M12 18v4M2 12h4M18 12h4" />
				</svg>
			</button>
		{/if}
		<div class="moment" aria-live="polite">
			{#key moment}
				{#if moment?.complete[0]}
					<div class="plaque">
						{#if moment.complete.length === 1}
							<p class="plaque-name"><bdi>{nameOf(moment.complete[0])}</bdi></p>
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
			here={locating.ready}
			bind:border
			onidle={() => whenIdle(() => file && loadSets(file))}
		/>
	{/if}
	<footer hidden={typing > 0}>
		<aside class="note">
			<p><Text of={(s) => s.how_to_play} /></p>
			{#if countingMisses && countMiss}
				<p><Text of={(s) => (s === en ? missesNote.en : missesNote.he)} /></p>
			{/if}
			<button type="button" class="link" onclick={dismiss}>
				<Text of={(s) => s.how_to_play_dismiss} />
			</button>
		</aside>
		<div class="actions">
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

{#if dialogs.ready}
	<dialogs.ready.default
		bind:this={panel}
		{moving}
		{reached}
		beaches={beaches.length}
		shore={allBeaches.length}
		{areas}
		visit={(points) => {
			moment = undefined;
			focus = { streets: [], beaches: [], stamps: points };
		}}
	/>
{/if}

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

	:global(.unloaded) {
		position: fixed;
		inset-block-start: 45%;
		inset-inline: var(--space-4);
		text-align: center;
	}

	:global(:root:lang(he) .unloaded [lang='en'], :root:lang(en) .unloaded [lang='he']) {
		display: none;
	}

	:global(body:has(.map:not([data-failed])) .unloaded) {
		display: none;
	}

	:global(.unloaded p) {
		margin-block: 0 var(--space-3);
	}

	main {
		display: flex;
		flex-direction: column;
		block-size: 100dvh;
	}

	header,
	footer {
		padding-inline: max(var(--space-4), env(safe-area-inset-left), env(safe-area-inset-right));
		position: relative;
		background: var(--paper);
	}

	header {
		padding-block-start: calc(var(--space-2) + env(safe-area-inset-top));
		border-block-end: var(--border-control);
	}

	.title,
	.mode,
	:global(.sets-top) {
		display: flex;
		align-items: center;
		justify-content: space-between;
	}

	.title {
		gap: var(--space-2);
	}

	h1 {
		margin: 0;
		font: var(--type-title);
	}

	:global(button, .actions a) {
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

	:global(.link) {
		margin-inline-end: calc(-1 * var(--space-2));
		padding-inline: var(--space-2);
		background: none;
		border: 0;
		text-decoration: underline;
		text-decoration-thickness: 1px;
		text-underline-offset: 4px;
	}

	:global(button:focus-visible, .actions a:focus-visible) {
		outline: var(--focus-ring);
		outline-offset: 2px;
	}

	form {
		display: flex;
		flex-direction: column;
		color: var(--ink-muted);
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

	input:not(:placeholder-shown) + .hint,
	:global(.share) {
		display: none;
	}

	form p {
		min-block-size: var(--space-6);
		box-sizing: border-box;
		margin: 0;
		padding-block: var(--space-1);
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

	header svg {
		inline-size: 20px;
		block-size: 20px;
		fill: none;
		stroke: currentcolor;
		stroke-width: 1.6;
		stroke-linecap: round;
	}

	:global(:root:lang(he)) .reached svg {
		transform: scaleX(-1);
	}

	.here {
		position: absolute;
		z-index: 1;
		inset-block-start: calc(100% + var(--space-3));
		inset-inline-end: max(var(--space-4), env(safe-area-inset-right));
		display: grid;
		place-items: center;
	}

	.moment {
		position: absolute;
		z-index: 1;
		inset-block-start: calc(100% + var(--space-3));
		inset-inline: var(--space-4);
		display: flex;
		justify-content: center;
		padding-inline: calc(max(var(--space-4), env(safe-area-inset-right)) + 40px);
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
		font: var(--type-plaque);
	}

	:global(.typing .plaque) {
		display: flex;
		align-items: baseline;
		justify-content: center;
		column-gap: var(--space-2);
		overflow: hidden;
		block-size: var(--space-6);
		padding: 0 var(--space-3);
	}

	:global(.typing .plaque p) {
		overflow: hidden;
		line-height: var(--space-6);
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	:global(.typing .plaque p:not(:has(bdi))) {
		flex: none;
	}

	:global(.typing .plaque .plaque-name) {
		font: var(--type-title);
		line-height: var(--space-6);
	}

	.figure {
		font: var(--type-figure);
	}

	.unit {
		color: var(--ink-muted);
		font: var(--type-unit);
	}

	footer {
		margin-block-start: auto;
		padding-block: var(--space-3) max(var(--space-2), env(safe-area-inset-bottom));
		border-block-start: var(--border-control);
	}

	@media (max-width: 639px) {
		:global(.typing) {
			--field-height: 44px;

			touch-action: pan-x pinch-zoom;
		}

		:global(.typing .here) {
			inset-block: auto calc(100% + var(--space-3));
		}

		:global(.typing .moment) {
			position: fixed;
			inset-block: max(var(--space-2), env(safe-area-inset-top)) auto;
			padding: 0;
		}

		:global(.typing form) {
			flex-direction: column-reverse;
			line-height: var(--space-5);
		}

		:global(.typing form p) {
			min-block-size: var(--space-5);
			padding-block: 0;
		}

		:global(.typing .strip) {
			translate: 0 -2px;
		}

		:global(.typing .title),
		:global(.typing .score) {
			display: none;
		}

		:global(.typing header) {
			order: 1;
			padding-block: 0 var(--space-1);
			border-block-start: var(--border-control);
			border-block-end: 0;
		}

		:global(.typing .share) {
			flex: 1;
			display: flex;
			flex-wrap: wrap;
			justify-content: flex-end;
			overflow: hidden;
			min-inline-size: min-content;
			block-size: var(--space-5);
		}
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

	:global(.strip),
	:global(.actions) {
		display: flex;
		gap: var(--space-2);
	}

	:global(dialog .actions) {
		flex-wrap: wrap;
	}

	:global(.actions button) {
		flex: 1 1 auto;
	}

	footer .actions button {
		flex-basis: 0;
	}

	.mode {
		gap: var(--space-2);
		min-block-size: var(--target);
		margin-inline-start: auto;
		font: var(--type-button);
		white-space: nowrap;
		cursor: pointer;
	}

	.mode input {
		flex: none;
		display: grid;
		place-items: center;
		inline-size: var(--space-4);
		block-size: var(--space-4);
		margin: 0;
		appearance: none;
		background: var(--sheet);
		color: inherit;
		border: 1.5px solid;
		border-radius: var(--radius);
		outline: none;
		cursor: inherit;
	}

	.mode input:checked {
		background: currentcolor;
	}

	.mode input:checked::before {
		content: '';
		inline-size: 4px;
		block-size: 8px;
		border: solid var(--sheet);
		border-width: 0 2px 2px 0;
		translate: 0 -1.5px;
		rotate: 45deg;
	}

	.mode:has(:focus-visible) {
		outline: var(--focus-ring);
		outline-offset: 2px;
	}

	.mode:has(:disabled) {
		color: var(--ink-muted);
		cursor: default;
	}

	.here[aria-pressed='true'],
	:global(.primary) {
		background: var(--ink);
		color: var(--sheet);
	}

	:global(.confirm) {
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

	:global(dialog) {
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

	:global(dialog[open]) {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 0 var(--space-2);
	}

	:global(dialog > :not(button)),
	:global(dialog > button:first-of-type:nth-last-of-type(odd)) {
		grid-column: 1 / -1;
	}

	:global(dialog > button:first-of-type:nth-last-of-type(3)) {
		margin-block-end: var(--space-2);
	}

	:global(dialog::backdrop) {
		background: var(--scrim);
	}

	:global(dialog p) {
		margin: 0 0 var(--space-5);
	}

	:global(dialog[open]),
	:global(dialog[open]::backdrop) {
		animation: appear var(--duration-dialog) var(--ease);
	}

	:global(h2) {
		margin: 0 0 var(--space-2);
		font: var(--type-dialog-title);
	}

	:global(.sets) {
		padding-block-start: 0;
	}

	:global(.sets p) {
		margin-block-end: var(--space-3);
		color: var(--ink-muted);
	}

	:global(.sets-top) {
		position: sticky;
		z-index: 1;
		inset-block-start: 0;
		padding-block: var(--space-3) var(--space-1);
		background: var(--sheet);
	}

	:global(.sets-top h2) {
		margin: 0;
	}

	:global(ul) {
		margin: 0;
		padding: 0;
		list-style: none;
	}

	:global(li) {
		display: grid;
		border-block-end: 1px solid var(--street-unnamed);
	}

	:global(li button) {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: var(--space-4);
		margin-inline: calc(-1 * var(--space-2));
		padding: var(--space-3) var(--space-2) var(--space-2);
		scroll-margin-block-start: 64px;
		background: none;
		color: inherit;
		border: 0;
		font: var(--type-title);
		text-align: start;
	}

	:global(li::after) {
		content: '';
		inline-size: var(--share);
		margin-block-end: -1px;
		border-block-end: 3px solid var(--ink);
	}

	:global(.partial) {
		color: var(--ink-muted);
	}

	:global(.count) {
		flex: none;
		font: var(--type-status);
	}

	:global(.count::after) {
		content: '';
		display: inline-block;
		margin-inline: var(--space-1) 2px;
		padding: 3px;
		border: solid;
		border-width: 2px 2px 0 0;
		translate: 0 -1.5px;
		rotate: 45deg;
	}

	:global(:root:lang(he) .count::after) {
		rotate: -135deg;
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
		:global(dialog[open]),
		:global(dialog[open]::backdrop),
		.plaque {
			animation: none;
		}
	}

	@media (hover: hover) {
		.reached:hover {
			box-shadow: inset 0 -3px var(--ink);
		}

		:global(
			button:not(.confirm, .primary, .link, .reached, [aria-pressed='true'], :disabled):hover
		) {
			background: var(--paper);
		}

		:global(.link:hover) {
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

		header,
		footer {
			position: static;
		}

		footer {
			grid-row: 2;
			border-block: 0 var(--border-control);
		}

		.here {
			inset-block-start: var(--space-4);
		}

		:global(:root:lang(he)) .here {
			inset-inline-end: calc(var(--panel) + var(--space-4));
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

		:global(dialog) {
			inline-size: var(--panel);
			margin-inline: 0 auto;
			border-inline-end: var(--border-control);
		}
	}

	:global(img) {
		display: block;
		inline-size: 100%;
		block-size: auto;
		max-block-size: 50dvh;
		object-fit: contain;
	}

	:global(.text) {
		margin: var(--space-3) 0 0;
		user-select: text;
	}

	:global(.copied) {
		min-block-size: var(--space-5);
		margin: 0;
		font: var(--type-status);
	}

	:global(.move) {
		justify-self: center;
		margin: var(--space-2) 0 0;
	}

	:global(.actions a) {
		display: inline-flex;
		align-items: center;
		padding-inline: var(--space-4);
		text-decoration: none;
	}
</style>
