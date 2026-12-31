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
	import { removing } from './boards-removal.ts';
	import { removal } from './boards-rules.ts';
	import * as strings from './boards-strings.ts';
	import Table from './boards-table.svelte';
	import { en, t } from './language.svelte.ts';
	import { tick } from 'svelte';

	type View = Visit['view'] | 'loading' | 'start' | 'ready' | 'elsewhere' | 'question';

	type Problem = Exclude<Refusal | Failure, 'member'>;

	type Question = {
		title: string;
		line: string;
		choices: { text: string; danger?: boolean; act: () => void }[];
	};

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
	let starter = $state(false);
	let mine = $state(false);
	let question: Question | undefined = $state.raw();
	let back: View = 'list';
	let top: HTMLElement | undefined = $state.raw();
	let pinned = $state(0);
	let nickname = $state('');
	let problem = $state<Problem>();
	let sending = $state(false);
	let reading = $state(false);
	let said = $state('');
	let score: () => number[];
	let turn = 0;

	const words = $derived(t() === en ? strings.en : strings.he);
	const titles: Partial<Record<View, string>> = $derived(words.titles);
	const parts = $derived(
		view === 'board'
			? labelParts(
					t(),
					titleNames(members, boards.find(({ board }) => linkTo(board) === link)?.names),
					members.length
				)
			: [
					{
						text:
							(view === 'question' && question?.title) ||
							(titles[view] ?? words.titles[mine ? 'list' : 'join'])
					}
				]
	);
	const form = $derived(view === 'start' || view === 'join' ? view : undefined);
	const message = $derived(view === 'ready' || view === 'full' || view === 'question');
	const opening = $derived(view === 'loading' && mine && link !== '#board');
	const line = $derived.by(() => {
		if (view === 'question') return problem ? words.lines[problem] : question?.line;
		if (view === 'join' || view === 'board') return '';
		return words.lines[opening ? 'opening' : view];
	});
	const wrongName = $derived(problem === 'nickname' || problem === 'taken');

	const go = (next: View) => {
		turn += 1;
		view = next;
		problem = undefined;
		sending = false;
		reading = false;
		said = '';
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
		} else go('loading');
		const now = turn;
		const found = await visit(link, mine);
		if (now !== turn) return;
		sending = false;
		if (found.view === 'list') {
			({ view, boards } = found);
			return;
		}
		if (found.view === 'board') {
			members = ranked(found.members, score());
			({ view, starter } = found);
			mine = true;
			await tick();
			pinned = (top?.offsetHeight ?? 1) - 1;
			return;
		}
		const news = said;
		go(found.view);
		said = news;
		if (found.view === 'join') count = found.members;
	};

	const ask = (asked: Question) => {
		if (view !== 'question') back = view;
		question = asked;
		go('question');
	};

	const attempt = async (
		work: () => Promise<Failure | undefined>,
		done: string,
		next = '#board'
	) => {
		if (sending) return;
		sending = true;
		problem = undefined;
		const now = turn;
		const failed = await work();
		if (now !== turn) return;
		sending = false;
		problem = failed;
		if (failed) return;
		void load(next, true);
		said = done;
	};

	const asking = (
		{ open, title, line: body, yes, done }: (typeof words)['leave'],
		work: () => Promise<Failure | undefined>
	) => ({
		text: open,
		act: () =>
			ask({
				title,
				line: body,
				choices: [{ text: yes, danger: true, act: () => void attempt(work, done) }]
			})
	});

	const actions = $derived([
		...(removal && starter && members.length > 1
			? [
					removing({
						english: t() === en,
						board: link.slice(linkTo('').length),
						members,
						ask,
						attempt: (work, done) => void attempt(work, done, link)
					})
				]
			: []),
		asking(words.leave, () => leave(link.slice(linkTo('').length)))
	]);

	const erasing = $derived(asking(words.erase, erase));

	const submit = async (event: SubmitEvent) => {
		event.preventDefault();
		if (sending || !form) return;
		sending = true;
		problem = undefined;
		const now = turn;
		const board = form === 'join' ? link.slice(linkTo('').length) : undefined;
		const entered = await enter({ action: form, board, nickname, score: score() });
		if (now !== turn) return;
		sending = false;
		const refused = 'problem' in entered ? entered.problem : undefined;
		if (refused === 'gone' || refused === 'full') go(refused);
		else if (refused === 'unreachable' && form === 'start') {
			await load('#board', true);
			if (view === 'list' && turn === now + 1) said = words.lost;
		} else if (refused && refused !== 'member') problem = refused;
		else if ('board' in entered && form === 'start') {
			link = linkTo(entered.board);
			go('ready');
		} else {
			void load(link, true);
			said = words.joined;
		}
	};

	const copy = async () => {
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
		closing?.focus();
	};
</script>

{#snippet mail()}
	<a href="mailto:{strings.contact}" style:color="inherit">
		<bdi style:white-space="nowrap">{strings.contact}</bdi>
	</a>
{/snippet}

<dialog class:sets={!message} bind:this={dialog} aria-labelledby="boards-title">
	<div class:sets-top={!message} bind:this={top}>
		<h2 id="boards-title" tabindex="-1" style:outline="none" bind:this={heading}>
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
	<div aria-live="polite">
		{#if said}
			<p style:color="var(--ink)">{said}</p>
		{/if}
		{#if line && (view !== 'list' || boards.length === 0) && !form}
			<p style:color="var(--ink)" style:margin-block="var(--space-1) var(--space-4)">
				{line}
			</p>
		{/if}
	</div>
	{#if form}
		{#if form === 'join'}
			<p>{words.members(count)}</p>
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
					{@const [before = '', after] = part.split(strings.contact)}
					<p style:color="var(--ink)">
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
			onclick={() => load(link, true)}
		>
			{words.toBoard}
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
	{:else if view === 'question'}
		{#each question?.choices as { text, danger, act } (text)}
			<button type="button" class:confirm={danger} aria-busy={danger && sending} onclick={act}>
				{text}
			</button>
		{/each}
		<button type="button" disabled={sending} onclick={() => go(back)}>{t().cancel}</button>
	{:else if view === 'board'}
		<div class="actions" style:margin-block-start="var(--space-2)">
			<button
				type="button"
				class:primary={members.length === 1}
				style:flex-basis="0"
				onclick={'share' in navigator ? send : copy}
			>
				{'share' in navigator ? words.send : words.copy}
			</button>
			<button type="button" style:flex-basis="0" aria-busy={sending} onclick={() => load()}>
				{words.refresh}
			</button>
		</div>
		<Table {members} {words} top={pinned} />
		{#if members.length > 1}
			<p style:margin-block="var(--space-4)">{words.report}{@render mail()}</p>
		{/if}
		{#each actions as { text, act } (text)}
			<button
				type="button"
				style:grid-column="1 / -1"
				style:margin-block="var(--space-2) 0"
				onclick={act}
			>
				{text}
			</button>
		{/each}
	{:else if view === 'cut'}
		<button type="button" class="primary" onclick={() => dialog?.close()}>{words.close}</button>
	{:else if view === 'version'}
		<button type="button" class="primary" onclick={() => location.reload()}>{words.reload}</button>
	{:else}
		{#if view === 'list' && boards.length > 0}
			<ul>
				{#each boards as { board, names, members: people } (board)}
					{@const label = labelParts(t(), names, people)}
					<li style:--share="0">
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
			<p style:margin-block="var(--space-4)">{words.invited}</p>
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
			<div style:margin-block-start="var(--space-5)" style:text-align="center">
				<button type="button" class="link" style:margin-inline="0" onclick={erasing.act}>
					{erasing.text}
				</button>
			</div>
		{/if}
		{#if view === 'full'}
			<button type="button" onclick={() => dialog?.close()}>{words.close}</button>
		{/if}
	{/if}
</dialog>
