<script lang="ts">
	import {
		enter,
		type Failure,
		linkTo,
		type Listed,
		type Refusal,
		visit,
		type Visit
	} from './boards-client.ts';
	import { labelParts, plainLabel } from './boards-label.ts';
	import * as strings from './boards-strings.ts';
	import { en, t } from './language.svelte.ts';

	type View = Visit['view'] | 'loading' | 'start' | 'ready' | 'elsewhere';

	type Problem = Exclude<Refusal | Failure, 'member'>;

	const home = 'https://rehov.app/';

	let dialog: HTMLDialogElement | undefined = $state.raw();
	let closing: HTMLElement | undefined = $state.raw();
	let heading: HTMLElement | undefined = $state.raw();
	let view = $state<View>('loading');
	let link = $state('');
	let game = $state('');
	let boards: Listed[] = $state.raw([]);
	let members = $state(0);
	let nickname = $state('');
	let problem = $state<Problem>();
	let sending = $state(false);
	let reading = $state(false);
	let said = $state<'joined' | 'lost' | 'copied' | 'blocked'>();
	let score: () => number[];
	let turn = 0;

	const words = $derived(t() === en ? strings.en : strings.he);
	const titles: Partial<Record<View, string>> = $derived(words.titles);
	const title = $derived(titles[view] ?? words.titles[link === '#board' ? 'list' : 'join']);
	const form = $derived(view === 'start' || view === 'join' ? view : undefined);
	const message = $derived(view === 'ready' || view === 'full');
	const line = $derived(view === 'join' ? '' : words.lines[view]);
	const wrongName = $derived(problem === 'nickname' || problem === 'taken');

	const go = (next: View) => {
		turn += 1;
		view = next;
		problem = undefined;
		sending = false;
		reading = false;
		said = undefined;
		heading?.focus();
	};

	const load = async (address = link) => {
		link = address;
		go('loading');
		const mine = turn;
		const found = await visit(link);
		if (mine !== turn) return;
		const news = said;
		if (found.view === 'list') {
			({ view, boards } = found);
			return;
		}
		go(found.view);
		said = news;
		if (found.view === 'join') members = found.members;
	};

	const submit = async (event: SubmitEvent) => {
		event.preventDefault();
		if (sending || !form) return;
		sending = true;
		problem = undefined;
		const mine = turn;
		const board = form === 'join' ? link.slice(linkTo('').length) : undefined;
		const entered = await enter({ action: form, board, nickname, score: score() });
		if (mine !== turn) return;
		sending = false;
		const refused = 'problem' in entered ? entered.problem : undefined;
		if (refused === 'gone' || refused === 'full') go(refused);
		else if (refused === 'unreachable' && form === 'start') {
			await load('#board');
			if (view === 'list' && turn === mine + 1) said = 'lost';
		} else if (refused && refused !== 'member') problem = refused;
		else if ('board' in entered && form === 'start') {
			link = linkTo(entered.board);
			go('ready');
		} else {
			void load('#board');
			said = 'joined';
		}
	};

	const copy = async () => {
		try {
			await navigator.clipboard.writeText(home + link);
			said = 'copied';
		} catch {
			said = 'blocked';
		}
	};

	const send = async () => {
		try {
			await navigator.share({ url: home + link });
		} catch (error) {
			if (!(error instanceof DOMException && error.name === 'AbortError')) said = 'blocked';
		}
	};

	export const show = (address: string, scores: () => number[], run: string) => {
		score = scores;
		game = run;
		if (location.origin + '/' === home) void load(address);
		else {
			link = address;
			go('elsewhere');
		}
		if (dialog?.open) return;
		dialog?.showModal();
		closing?.focus();
	};
</script>

<dialog class:sets={!message} bind:this={dialog} aria-labelledby="boards-title">
	<div class:sets-top={!message}>
		<h2 id="boards-title" tabindex="-1" style:outline="none" bind:this={heading}>{title}</h2>
		{#if !message}
			<button type="button" class="link" bind:this={closing} onclick={() => dialog?.close()}>
				{words.close}
			</button>
		{/if}
	</div>
	<div aria-live="polite">
		{#if said}
			<p style:color="var(--ink)">{words[said]}</p>
		{/if}
		{#if !form && (view !== 'list' || boards.length === 0)}
			<p style:color="var(--ink)" style:margin-block="var(--space-1) var(--space-4)">
				{line}
			</p>
		{/if}
	</div>
	{#if form}
		{#if form === 'join'}
			<p>{words.members(members)}</p>
		{/if}
		<form
			id="boards-form"
			class:missed={wrongName}
			style:margin-block-start={form === 'start' ? 'var(--space-2)' : undefined}
			onsubmit={submit}
		>
			<label
				for="nickname"
				style:margin-block-end="var(--space-1)"
				style:color="var(--ink)"
				style:font="var(--type-button)"
			>
				{words.nickname}
			</label>
			<div class="field">
				<input
					id="nickname"
					type="text"
					dir="auto"
					autocomplete="off"
					spellcheck="false"
					aria-describedby="nickname-line"
					aria-invalid={wrongName}
					bind:value={nickname}
					oninput={() => (problem = undefined)}
				/>
			</div>
			<p
				id="nickname-line"
				aria-live="polite"
				style:color={wrongName ? 'var(--danger)' : problem && 'var(--ink)'}
			>
				{problem ? words.lines[problem] : words.longest}
			</p>
		</form>
		<p style:color="var(--ink)">{words.lines.start}</p>
		<div style:margin-block-end="var(--space-2)">
			<button
				type="button"
				class="link"
				aria-expanded={reading}
				style:display="flex"
				style:align-items="center"
				style:gap="var(--space-2)"
				style:margin-inline="calc(-1 * var(--space-2))"
				onclick={() => (reading = !reading)}
			>
				<span class="count" style:rotate={reading ? (t() === en ? '90deg' : '-90deg') : undefined}
				></span>
				{words.keep}
			</button>
			{#if reading}
				{#each words.kept as part (part)}
					{@const [before, after] = part.split(strings.contact)}
					<p style:color="var(--ink)" style:white-space="pre-line">
						{before}{#if after !== undefined}<bdi style:white-space="nowrap">
								{strings.contact}
							</bdi>{after}{/if}
					</p>
				{/each}
			{/if}
		</div>
		<button type="submit" form="boards-form" class="primary" aria-busy={sending}>
			{words.enter[form]}
		</button>
	{:else if view === 'ready'}
		{#if 'share' in navigator}
			<button type="button" class="primary" style:grid-column="auto" onclick={send}>
				{words.send}
			</button>
		{/if}
		<button
			type="button"
			class:primary={!('share' in navigator)}
			style:margin-block-end={'share' in navigator ? 'var(--space-2)' : undefined}
			onclick={copy}
		>
			{words.copy}
		</button>
		<button
			type="button"
			style:grid-column={'share' in navigator ? '1 / -1' : undefined}
			onclick={() => load('#board')}
		>
			{words.titles.list}
		</button>
	{:else if view === 'elsewhere'}
		<div class="actions">
			<a
				href={home + (link === '#board' ? '' : link)}
				style:flex="auto"
				style:justify-content="center"
				style:background="var(--ink)"
				style:color="var(--sheet)"
			>
				{link === '#board' ? words.there : words.thisBoardThere}
			</a>
			{#if game}
				<a href={home + game} style:flex="auto" style:justify-content="center">{words.bring}</a>
			{/if}
		</div>
	{:else if ['offline', 'busy', 'unreachable', 'storage'].includes(view)}
		<button type="button" class="primary" onclick={() => load()}>{words.retry}</button>
	{:else if view === 'cut'}
		<button type="button" class="primary" onclick={() => dialog?.close()}>{words.close}</button>
	{:else if view === 'version'}
		<button type="button" class="primary" onclick={() => location.reload()}>{words.reload}</button>
	{:else}
		{#if view === 'list' && boards.length > 0}
			<ul>
				{#each boards as { board, names, members: count } (board)}
					{@const parts = labelParts(t(), names, count)}
					<li style:--share="0">
						<button type="button" aria-label={plainLabel(parts)}>
							<span>
								{#each parts as { text, name } (text)}
									{#if name}<bdi>{text}</bdi>{:else}{text}{/if}
								{/each}
							</span>
							<span class="count"></span>
						</button>
					</li>
				{/each}
			</ul>
			<p style:margin-block="var(--space-4)">{words.invited}</p>
		{/if}
		<button type="button" class="primary" disabled={view === 'loading'} onclick={() => go('start')}>
			{words.start}
		</button>
		{#if view === 'full'}
			<button type="button" onclick={() => dialog?.close()}>{words.close}</button>
		{/if}
	{/if}
</dialog>
