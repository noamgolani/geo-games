<script module lang="ts">
	export { en, enFound, he, heFound } from './later-strings.ts';
	export { arrive, depart } from './run-move.ts';
</script>

<script lang="ts">
	import { tick } from 'svelte';
	import { allGardens, areaPoints } from './area-points.ts';
	import type { Matcher, Progress } from './engine.ts';
	import { en, t } from './language.svelte.ts';
	import * as later from './later-strings.ts';
	import type { mover, Words } from './moving.svelte.ts';
	import type { Neighbourhood } from './reached.svelte.ts';
	import { linkOf } from './run-link.ts';
	import type { picture } from './share.ts';
	import type { AreaFile } from './stamps.ts';

	type Props = {
		moving: ReturnType<typeof mover>;
		reached: Neighbourhood[];
		beaches: number;
		shore: number;
		gardens: number;
		areas?: AreaFile | null;
		visit: (points: [number, number][]) => void;
	};
	let { moving, reached, beaches, shore, gardens, areas, visit }: Props = $props();

	let reachedList: HTMLDialogElement | undefined = $state.raw();
	let moveQuestion: HTMLDialogElement | undefined = $state.raw();
	let dialog: HTMLDialogElement | undefined = $state.raw();
	let shareText: HTMLElement | undefined = $state.raw();
	let sharing:
		(Awaited<ReturnType<typeof picture>> & { download: string; native: boolean }) | undefined =
		$state.raw();
	let copied = $state(false);

	const english = $derived(t() === en);
	const words = $derived(english ? later.en : later.he);
	const word = (line: Words | undefined) => (english ? line?.en : line?.he);

	const gardenRow = $derived({
		set: undefined,
		name: t().reached_gardens,
		share: gardens / allGardens.length,
		count: words.reached_count(gardens, allGardens.length)
	});

	const sets = $derived(
		[undefined, ...reached].map((set) => {
			const { named, total } = set ?? { named: beaches, total: shore };
			return {
				set,
				name: word(set) ?? t().reached_beaches,
				share: named / total,
				count: words[set ? 'reached_count' : 'shore_count'](named, total)
			};
		})
	);

	const rows = $derived(gardens > 0 ? [...sets.slice(0, 1), gardenRow, ...sets.slice(1)] : sets);

	export const boards = async (lookup: Matcher | undefined, run: Progress) => {
		if (BOARDS) await (await import('./boards.ts')).open(run, () => lookup && linkOf(lookup, run));
	};

	export const list = () => {
		if (!reachedList?.open) reachedList?.showModal();
	};

	export const share = async (drawn: Awaited<ReturnType<typeof picture>>) => {
		if (sharing) return;
		sharing = {
			...drawn,
			download: URL.createObjectURL(drawn.png),
			native: 'canShare' in navigator && navigator.canShare({ files: [drawn.png] })
		};
		copied = false;
		await tick();
		if (moving.question) closed();
		else dialog?.showModal();
	};

	$effect(() => {
		if (!moving.question) moveQuestion?.close();
		else if (!moveQuestion?.open) moveQuestion?.showModal();
	});

	const sendPicture = async () => {
		if (!sharing) return;
		try {
			await navigator.share({ files: [sharing.png], text: sharing.message });
			dialog?.close();
		} catch {}
	};

	const copy = async () => {
		try {
			await navigator.clipboard.writeText(sharing?.message ?? '');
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

<dialog
	bind:this={moveQuestion}
	onclose={() => moving.close()}
	aria-labelledby="move-title"
	aria-describedby="move-body"
>
	<h2 id="move-title">{word(moving.question?.title)}</h2>
	<p id="move-body" aria-live="polite">{word(moving.question?.body)}</p>
	{#each moving.question?.choices ?? [] as choice (choice.label.en)}
		<button
			type="button"
			class:confirm={choice.danger}
			class:primary={choice.primary}
			onclick={() => choice.act()}
		>
			{word(choice.label)}
		</button>
	{/each}
	<button type="button" autofocus onclick={() => moving.close()}>
		{word(moving.question?.close)}
	</button>
</dialog>

<dialog class="sets" bind:this={reachedList} aria-labelledby="reached-title">
	<div class="sets-top">
		<h2 id="reached-title">{gardens > 0 ? words.reached_with_gardens : t().reached}</h2>
		<button type="button" class="link" onclick={() => reachedList?.close()}>
			{words.close}
		</button>
	</div>
	<p>{words.reached_rule}</p>
	<ul>
		{#each rows as row (row.name)}
			<li class:partial={row.share < 1} style:--share="{row.share * 100}%">
				<button
					type="button"
					disabled={!row.set && areas === undefined}
					onclick={() => {
						reachedList?.close();
						visit(row === gardenRow ? allGardens.map(({ at }) => at) : areaPoints(areas, row.set));
					}}
				>
					<bdi>{row.name}</bdi>
					<span class="count">{row.count}</span>
				</button>
			</li>
		{/each}
	</ul>
</dialog>

<dialog bind:this={dialog} onclose={closed} aria-label={t().share}>
	{#if sharing}
		<img src={sharing.svg} alt={sharing.alt} />
		<p bind:this={shareText} class="text">{sharing.message}</p>
		<p class="copied" aria-live="polite">{copied ? words.copied : ''}</p>
		<div class="actions">
			{#if sharing.native}
				<button type="button" onclick={sendPicture}>{t().share}</button>
			{/if}
			<a href={sharing.download} download="tel-aviv.png">{words.save_picture}</a>
			<button type="button" onclick={copy}>{words.copy_text}</button>
			<button type="button" onclick={() => dialog?.close()}>{words.close}</button>
		</div>
		<button
			type="button"
			class="link move"
			onclick={() => {
				dialog?.close();
				void moving.send();
			}}
		>
			{words.move}
		</button>
	{/if}
</dialog>
