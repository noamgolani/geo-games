<script lang="ts">
	import '#lib/tokens.css';
	import { onMount, tick } from 'svelte';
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
		union,
		unpackBeaches
	} from '#lib/engine.ts';
	import { shake, watchKeyboard } from '#lib/keyboard.ts';
	import {
		en,
		he,
		inOneLine,
		remember,
		showing,
		start,
		switchLanguage,
		t
	} from '#lib/language.svelte.ts';
	import { firstUse, keepScore, keepUp, mover, readSaved, unloaded } from '#lib/moving.svelte.ts';
	import type { Words } from '#lib/moving.svelte.ts';
	import { fetchStreets } from '#lib/places.ts';
	import { loadSets, type Neighbourhood, newsOf, reachedBy } from '#lib/reached.svelte.ts';
	import StreetMap, { fetchAreas, startMapLibrary } from '#lib/StreetMap.svelte';
	import Text from '#lib/Text.svelte';
	import { beaconTokens, countingMisses, missesNote, startCounting } from '#lib/visits.ts';
	import './page.css';

	type Panel = ReturnType<typeof import('#lib/Dialogs.svelte').default>;

	const allBeaches = unpackBeaches(globalThis.document?.body.dataset.beaches ?? '');

	let file: StreetFile | undefined = $state.raw();
	let progress = $state.raw(newProgress());
	let otherMode = newProgress(true);
	let text = $state('');
	let said: '' | 'moved' | 'undrawn' | ReturnType<typeof answer> = $state('');
	let found: Street[] = $state.raw([]);
	let sand: Beach[] = $state.raw([]);
	let apart: ReturnType<typeof guess>['apart'] = $state.raw([]);
	let focus: Focus = $state.raw({ streets: [], beaches: [] });
	let box: HTMLInputElement | undefined = $state();
	let lookup: Matcher | undefined;
	let countMiss: ((typed: string, language: string, mode: string) => void) | undefined =
		$state.raw();
	let startOverQuestion: HTMLDialogElement | undefined = $state.raw();
	let moved: Words | undefined = $state.raw();
	let again: (() => void) | undefined = $state.raw();
	let typing = $state(0);
	let pannedBy = $state(0);
	let moment: Record<'half' | 'complete', Neighbourhood[]> | undefined = $state.raw();
	let border: [number, number][][] | undefined = $state.raw();
	let areas: Awaited<ReturnType<typeof fetchAreas>> | null = $state.raw();

	const namedStreets = $derived(progress.named);
	const beaches = $derived(progress.beaches);
	const unstarted = $derived(progress.named.length === 0);
	const growing = $derived(progress.hard && !unstarted);

	const reached = $derived(reachedBy(namedStreets));
	const complete = $derived(reached.filter((set) => set.complete));
	const word = (words: Words | undefined) => (t() === en ? words?.en : words?.he) ?? '';
	const stamps = $derived(
		complete.map((set) => ({
			code: set.code,
			name: word(set.map),
			label: set.label,
			total: set.total
		}))
	);
	const tally = $derived(file && score(file, progress));
	const whole = $derived(tally?.named === tally?.total && beaches.length === allBeaches.length);
	let busy = $state(false);
	let panel: Panel | undefined = $state.raw();

	const save = () => remember(progressKey(progress.hard), saveProgress(progress));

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
		keepUp(game);
		moving.take();
		const token = beaconTokens.get(location.hostname);
		if (token) {
			const beacon = document.createElement('script');
			beacon.src = 'https://static.cloudflareinsights.com/beacon.min.js';
			beacon.dataset.cfBeacon = JSON.stringify({ token });
			document.body.append(beacon);
		}
		if (countingMisses) countMiss = startCounting(readSaved('note-misses') === 'dismissed');
		const loaded = await fetchStreets(startMapLibrary);
		if (!loaded) return;
		file = loaded;
		const hard = readSaved('mode') === 'hard';
		progress = saved(hard) ?? newProgress(hard);
		otherMode = saved(!hard) ?? newProgress(!hard);
		lookup = matcher(loaded, allBeaches);
		if (early) apply();
		prepareHardMode();
		void moving.open();
		if (BOARDS) whenIdle(() => keepScore(loaded));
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
		apart = result.apart;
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
		const behind = readSaved(progressKey(progress.hard)) !== saveProgress(progress);
		progress = result.progress;
		if (isNew) {
			if (behind) progress = union(progress, saved(progress.hard) ?? progress);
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
			stamps: (whole ? complete : moment?.complete)?.map((set) => set.label)
		};
	};

	const startOver = () => {
		startOverQuestion?.close();
		show(newProgress(progress.hard));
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

	const say = (words: Words, run?: typeof progress, retry?: () => void) => {
		if (run) {
			if (run.hard !== progress.hard) switchMode();
			show(run);
			focus = { streets: [], beaches: [] };
			save();
		}
		moved = words;
		again = retry;
		said = 'moved';
	};

	const saved = (hard: boolean, kept = readSaved(progressKey(hard))) =>
		file && kept !== null ? loadProgress(file, kept, hard, allBeaches) : undefined;

	const show = (run: typeof progress) => {
		if (run.hard === progress.hard) [progress, said, moment] = [run, '' as const, undefined];
		else otherMode = run;
	};

	const game = () => ({ lookup, shown: progress, other: otherMode, saved, show });

	const moving = mover(game, say);

	const notLoaded = () => say(unloaded);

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
		if (!areas) areas = undefined;
		areas ??= (await fetchAreas()) ?? null;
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
		} catch {
			said = 'undrawn';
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
		<form
			onsubmit={submit}
			class:missed={said === 'missed'}
			class:undrawn={said === 'undrawn' || (said === 'moved' && moved?.failed)}
		>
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
			<div class="strip" tabindex="-1">
				<p aria-live="polite">
					{#if said === 'missed'}
						<Text of={(s) => s.missed} />
					{:else if said === 'undrawn'}
						<Text of={(s) => s.undrawn} />
					{:else if said === 'apart'}
						{#key apart}<Text of={(s) => s.apart} />{/key}
					{:else if said === 'again'}
						<Text of={(s) => s.again} /><bdi>
							{found[0] ? t().name(found[0]) : t().beach(sand[0])}
						</bdi>
					{:else if said === 'beach'}
						<bdi>{t().beach(sand[0])}</bdi><Text
							of={(s) =>
								apart.length > 0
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
					{:else if said === 'moved' && again}
						<button
							type="button"
							class="link"
							onclick={(event) => {
								said = '';
								event.currentTarget.closest<HTMLElement>('.strip')?.focus();
								again?.();
							}}
						>
							{word(moved)}
						</button>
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
				<Text
					of={(s) => inOneLine(s.score_cells(tally.km, tally.percent, tally.named, tally.total))}
				/>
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
				{#if moment && whole}
					<div class="plaque whole" {@attach () => box?.blur()}>
						<p class="plaque-name">{t().whole_city}</p>
						<p>{t().all_streets(namedStreets.length + beaches.length)}</p>
						<button type="button" class="primary" onclick={share}>
							<Text of={(s) => s.share} />
						</button>
					</div>
				{:else if moment?.complete[0]}
					<div class="plaque">
						{#if moment.complete.length === 1}
							<p class="plaque-name"><bdi>{word(moment.complete[0])}</bdi></p>
							<p>{t().all_streets(moment.complete[0].total)}</p>
						{:else}
							<p class="plaque-name">{t().neighbourhoods_complete(moment.complete.length)}</p>
							<p>
								{#each moment.complete.slice(0, 3) as set, index (set.code)}
									{index > 0 ? ' · ' : ''}<bdi>{word(set)}</bdi>
								{/each}
								{t().more_beaches(moment.complete.length - 3)}
							</p>
						{/if}
					</div>
				{/if}
				{#each moment?.half ?? [] as set (set.code)}
					<p class="hidden"><bdi>{word(set)}</bdi> {t().reached_streets(set.named, set.total)}</p>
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
			<button
				type="button"
				class="link"
				onclick={() => {
					closeNote();
					box?.focus();
				}}
			>
				<Text of={(s) => s.how_to_play_dismiss} />
			</button>
		</aside>
		<div class="actions">
			<button type="button" disabled={!file} onclick={() => startOverQuestion?.showModal()}>
				<Text of={(s) => s.start_over} />
			</button>
			<button type="button" hidden={!BOARDS} disabled={!file} onclick={moving.boards}>
				<Text of={(s) => s.friends_board} />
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
			if (!points[0]) return notLoaded();
			moment = undefined;
			focus = { streets: [], beaches: [], stamps: points };
		}}
	/>
{/if}
