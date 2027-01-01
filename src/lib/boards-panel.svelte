<script lang="ts">
	import {
		enter,
		erase,
		type Failure,
		hasSecret,
		leave,
		linkTo,
		type Listed,
		type Member,
		type Refusal,
		visit,
		type Visit
	} from './boards-client.ts';
	import { labelParts, plainLabel } from './boards-label.ts';
	import { ranked, titleNames } from './boards-rank.ts';
	import * as strings from './boards-strings.ts';
	import Table from './boards-table.svelte';
	import { en, t } from './language.svelte.ts';
	import { tick } from 'svelte';

	type View = Visit['view'] | 'loading' | 'start' | 'ready' | 'elsewhere' | 'question';

	type Problem = Exclude<Refusal | Failure, 'member'>;

	type Question = 'leave' | 'erase';

	const home = 'https://rehov.app/';

	let dialog: HTMLDialogElement | undefined = $state.raw();
	let closing: HTMLElement | undefined = $state.raw();
	let heading: HTMLElement | undefined = $state.raw();
	let view = $state<View>('loading');
	let link = $state('');
	let game = $state('');
	let boards: Listed[] = $state.raw([]);
	let count = $state(0);
	let members: Member[] = $state.raw([]);
	let mine = $state(false);
	let question = $state<Question>('leave');
	let top: HTMLElement | undefined = $state.raw();
	let pinned = $state(0);
	let nickname = $state('');
	let problem = $state<Problem>();
	let sending = $state(false);
	let reading = $state(false);
	let said = $state('');
	let arrived = $state(false);
	let score: () => number[];
	let turn = 0;

	const words = $derived(t() === en ? strings.en : strings.he);
	const titles: Partial<Record<View, string>> = $derived(words.titles);
	const opening = $derived(view === 'loading' && link !== '#board');
	const title = $derived.by(() => {
		if (view === 'question') return words[question].title;
		if (opening) return words.opening;
		return titles[view] ?? words.titles[mine ? 'list' : 'join'];
	});
	const parts = $derived(
		view === 'board'
			? labelParts(
					t(),
					titleNames(members, boards.find(({ board }) => linkTo(board) === link)?.names),
					members.length
				)
			: [{ text: title }]
	);
	const form = $derived(view === 'start' || view === 'join' ? view : undefined);
	const message = $derived(view === 'ready' || view === 'full' || view === 'question');
	const line = $derived.by(() => {
		if (view === 'question') return problem ? words.lines[problem] : words[question].line;
		if (view === 'start' || view === 'join' || view === 'board' || opening) return '';
		return words.lines[view];
	});
	const wrongName = $derived(problem === 'nickname' || problem === 'taken');

	const go = (next: View) => {
		turn += 1;
		view = next;
		problem = undefined;
		sending = false;
		reading = false;
		said = '';
		arrived = false;
		heading?.focus();
	};

	const load = async (address = link, own = mine) => {
		const again = view === 'board' && address === link;
		link = address;
		mine = own;
		if (again) {
			turn += 1;
			sending = true;
			said = '';
			arrived = false;
		} else go('loading');
		const now = turn;
		const found = await visit(link, mine);
		if (now !== turn) return;
		sending = false;
		if (found.view === 'list') {
			({ view, boards } = found);
			arrived = true;
			return;
		}
		if (found.view === 'board') {
			members = ranked(found.members, score());
			view = found.view;
			mine = true;
			arrived = true;
			await tick();
			reach();
			return;
		}
		const news = said;
		go(found.view);
		said = news;
		if (found.view === 'join') {
			count = found.members;
			arrived = true;
		}
	};

	const ask = (asked: Question) => {
		question = asked;
		go('question');
	};

	const confirm = async () => {
		if (sending) return;
		sending = true;
		problem = undefined;
		const now = turn;
		const failed = await (question === 'leave' ? leave(link.slice(-22)) : erase());
		if (now !== turn) return;
		sending = false;
		problem = failed;
		if (failed) return;
		void load('#board', true);
		said = words[question].done;
	};

	const reach = () => {
		pinned = (top?.offsetHeight ?? 1) - 1;
		const shown = dialog?.querySelector('form:focus-within');
		shown?.querySelector('.primary')?.scrollIntoView(false);
		shown?.querySelector('input')?.scrollIntoView({ block: 'nearest' });
		shown?.querySelector('p')?.scrollIntoView({ block: 'nearest' });
	};

	const submit = async (event: SubmitEvent) => {
		event.preventDefault();
		if (sending || !form) return;
		sending = true;
		problem = undefined;
		const now = turn;
		const board = form === 'join' ? link.slice(-22) : undefined;
		const entered = await enter({ action: form, board, nickname, score: score() });
		if (now !== turn) return;
		sending = false;
		const refused = 'problem' in entered ? entered.problem : undefined;
		if (refused === 'gone' || refused === 'full') go(refused);
		else if (refused === 'unreachable' && form === 'start') {
			await load('#board', true);
			if (view === 'list' && turn === now + 1) said = words.lost;
		} else if (refused && refused !== 'member') {
			problem = refused;
			await tick();
			reach();
		} else if ('board' in entered && form === 'start') {
			link = linkTo(entered.board);
			go('ready');
		} else {
			void load(link, true);
			said = words.joined;
		}
	};

	const copy = async () => {
		said = '';
		try {
			await navigator.clipboard.writeText(home + link);
			said = words.copied;
		} catch {
			said = words.blocked;
		}
	};

	const send = async () => {
		try {
			await navigator.share({ url: home + link });
		} catch (error) {
			if (!(error instanceof DOMException && error.name === 'AbortError')) said = words.blocked;
		}
	};

	export const show = (address: string, scores: () => number[], run: string) => {
		score = scores;
		game = run;
		if (location.origin + '/' === home) void load(address, address === '#board');
		else {
			link = address;
			mine = address === '#board';
			go('elsewhere');
		}
		if (dialog?.open) return;
		dialog?.showModal();
		(address === '#board' ? closing : heading)?.focus();
	};
</script>

<svelte:window onresize={reach} />

{#snippet mail()}
	<a href="mailto:{strings.contact}" style="color: inherit">
		<bdi style="white-space: nowrap">{strings.contact}</bdi>
	</a>
{/snippet}

<dialog class:sets={!message} bind:this={dialog} aria-labelledby="boards-title">
	<div
		class:sets-top={!message}
		class:turned={!message}
		style="grid-column: 1 / -1"
		bind:this={top}
	>
		<h2 id="boards-title" tabindex="-1" style="outline: none" bind:this={heading}>
			{#each parts as { text, name } (text)}
				{#if name}<bdi>{text}</bdi>{:else}{text}{/if}
			{/each}
		</h2>
		{#if !message}
			<button type="button" class="link" bind:this={closing} onclick={() => dialog?.close()}>
				{words.close}
			</button>
		{/if}
	</div>
	<div class:turned={view === 'board'} style="align-self: end" aria-live="polite">
		{#if said}
			<p style="color: var(--ink)">{said}</p>
		{/if}
		{#if line && (view !== 'list' || boards.length === 0)}
			<p style="color: var(--ink); margin-block: var(--space-1) var(--space-4)">
				{line}
			</p>
		{/if}
		<span class="hidden">{arrived ? plainLabel(parts) : ''}</span>
	</div>
	{#if form}
		{#if form === 'join'}
			<p>{words.members(count)}</p>
		{/if}
		<p style="color: var(--ink)">{words.lines.start}</p>
		<div>
			<button
				type="button"
				class="link"
				aria-expanded={reading}
				style="display: flex; align-items: center; gap: var(--space-2); margin-inline: calc(-1 * var(--space-2))"
				onclick={() => (reading = !reading)}
			>
				<span class="count" style:rotate={reading ? (t() === en ? '90deg' : '-90deg') : undefined}
				></span>
				{words.keep}
			</button>
			{#if reading}
				{#each words.kept as part (part)}
					{@const [before = '', after] = part.split(strings.contact)}
					<p style="color: var(--ink)">
						{#each before.split('\n') as item (item)}
							<span
								style:display={part.includes('\n') ? 'block' : undefined}
								style:margin-block-end="var(--space-1)"
							>
								{item}
							</span>
						{/each}
						{#if after !== undefined}{@render mail()}{/if}
					</p>
				{/each}
			{/if}
		</div>
		<form class:missed={wrongName} style="margin-block-start: var(--space-2)" onsubmit={submit}>
			<label
				for="nickname"
				style="margin-block-end: var(--space-1); color: var(--ink); font: var(--type-button)"
			>
				{words.nickname}
			</label>
			<div class="field">
				<input
					id="nickname"
					style="scroll-margin-block-start: 64px"
					dir="auto"
					autocomplete="off"
					autocapitalize="off"
					spellcheck="false"
					enterkeyhint="go"
					aria-describedby="nickname-line"
					aria-invalid={wrongName}
					bind:value={nickname}
					onfocus={reach}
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
			<button type="submit" class="primary" aria-busy={sending}>
				{words.enter[form]}
			</button>
		</form>
	{:else if view === 'ready'}
		{#if 'share' in navigator}
			<button type="button" class="primary" style="grid-column: auto" onclick={send}>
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
			onclick={() => load(link, true)}
		>
			{words.toBoard}
		</button>
	{:else if view === 'elsewhere'}
		<div class="actions">
			<a
				href={home + (link === '#board' ? '' : link)}
				style="background: var(--ink); color: var(--sheet)"
			>
				{link === '#board' ? words.there : words.thisBoardThere}
			</a>
			{#if game}
				<a href={home + game}>{words.bring}</a>
			{/if}
		</div>
	{:else if ['offline', 'busy', 'unreachable', 'storage'].includes(view)}
		<button type="button" class="primary" onclick={() => load()}>{words.retry}</button>
	{:else if view === 'question'}
		<button type="button" class="confirm" aria-busy={sending} onclick={confirm}>
			{words[question].yes}
		</button>
		<button
			type="button"
			disabled={sending}
			onclick={() => go(question === 'leave' ? 'board' : 'list')}
		>
			{t().cancel}
		</button>
	{:else if view === 'board'}
		<div class="actions turned" style="align-self: end; margin-block-start: var(--space-2)">
			<button
				type="button"
				class:primary={members.length === 1}
				style="flex-basis: 0; min-inline-size: max-content"
				onclick={'share' in navigator ? send : copy}
			>
				{'share' in navigator ? words.send : words.copy}
			</button>
			<button type="button" style="flex-basis: 0" aria-busy={sending} onclick={() => load()}>
				{words.refresh}
			</button>
		</div>
		<Table {members} {words} top={pinned} />
		{#if members.length > 1}
			<p style="margin-block: var(--space-4)">{words.report}{@render mail()}</p>
		{/if}
		<button
			type="button"
			style:grid-column="1 / -1"
			style:margin-block="{members.length > 1 ? 'var(--space-2)' : 'var(--space-5)'} 0"
			onclick={() => ask('leave')}
		>
			{words.leave.open}
		</button>
	{:else if view === 'cut'}
		<button type="button" class="primary" onclick={() => dialog?.close()}>{words.close}</button>
	{:else if view === 'version'}
		<button type="button" class="primary" onclick={() => location.reload()}>{words.reload}</button>
	{:else}
		{#if view === 'list' && boards.length > 0}
			<ul>
				{#each boards as { board, names, members: people } (board)}
					{@const label = labelParts(t(), names, people)}
					<li style="--share: 0%">
						<button
							type="button"
							aria-label={plainLabel(label)}
							onclick={() => load(linkTo(board), true)}
						>
							<span>
								{#each label as { text, name } (text)}
									{#if name}<bdi>{text}</bdi>{:else}{text}{/if}
								{/each}
							</span>
							<span class="count"></span>
						</button>
					</li>
				{/each}
			</ul>
			<p style="margin-block: var(--space-4)">{words.invited}</p>
		{/if}
		{#if !opening}
			<button
				type="button"
				class="primary"
				disabled={view === 'loading'}
				onclick={() => go('start')}
			>
				{words.start}
			</button>
		{/if}
		{#if view === 'gone' && mine}
			<button type="button" onclick={() => load('#board', true)}>{words.titles.list}</button>
		{/if}
		{#if view === 'list' && hasSecret()}
			<div style="margin-block-start: var(--space-5); text-align: center">
				<button type="button" class="link" style="margin-inline: 0" onclick={() => ask('erase')}>
					{words.erase.open}
				</button>
			</div>
		{/if}
		{#if view === 'full'}
			<button type="button" onclick={() => dialog?.close()}>{words.close}</button>
		{/if}
	{/if}
</dialog>
