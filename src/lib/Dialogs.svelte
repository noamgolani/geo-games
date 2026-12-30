<script lang="ts">
	import { tick } from 'svelte';
	import { en, t } from './language.svelte.ts';
	import * as later from './later-strings.ts';
	import type { mover, Words } from './moving.svelte.ts';
	import type { Neighbourhood } from './reached.svelte.ts';
	import type { picture } from './share.ts';

	type Props = {
		moving: ReturnType<typeof mover>;
		reached: Neighbourhood[];
		beaches: number;
		shore: number;
	};
	let { moving, reached, beaches, shore }: Props = $props();

	let reachedList: HTMLDialogElement | undefined = $state.raw();
	let moveQuestion: HTMLDialogElement | undefined = $state.raw();
	let dialog: HTMLDialogElement | undefined = $state.raw();
	let shareText: HTMLElement | undefined = $state.raw();
	let sharing:
		| { preview: string; alt: string; download: string; text: string; png: File; native: boolean }
		| undefined = $state.raw();
	let copied = $state(false);

	const english = $derived(t() === en);
	const words = $derived(english ? later.en : later.he);
	const word = (line: Words | undefined) => (english ? line?.en : line?.he);

	const rows = $derived([
		{
			name: t().reached_beaches,
			named: beaches,
			total: shore,
			count: words.shore_count(beaches, shore)
		},
		...reached.map((set) => ({
			name: english ? set.en : set.he,
			named: set.named,
			total: set.total,
			count: words.reached_count(set.named, set.total)
		}))
	]);

	export const list = () => {
		if (!reachedList?.open) reachedList?.showModal();
	};

	export const share = async ({ svg, png, alt, message }: Awaited<ReturnType<typeof picture>>) => {
		if (sharing) return;
		const native = 'canShare' in navigator && navigator.canShare({ files: [png] });
		sharing = {
			preview: svg,
			alt,
			download: URL.createObjectURL(png),
			text: message,
			png,
			native
		};
		copied = false;
		await tick();
		dialog?.showModal();
	};

	$effect(() => {
		if (!moving.question) moveQuestion?.close();
		else if (!moveQuestion?.open) moveQuestion?.showModal();
	});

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

<dialog
	bind:this={moveQuestion}
	onclose={moving.close}
	aria-labelledby="move-title"
	aria-describedby="move-body"
>
	<h2 id="move-title">{word(moving.question?.title)}</h2>
	<p id="move-body" aria-live="polite">{word(moving.question?.body)}</p>
	{#each moving.question?.choices ?? [] as { label, danger, primary, act } (label.en)}
		<button type="button" class:confirm={danger} class:primary onclick={act}>{word(label)}</button>
	{/each}
	<button type="button" autofocus onclick={moving.close}>
		{word(moving.question?.close)}
	</button>
</dialog>

<dialog class="sets" bind:this={reachedList} aria-labelledby="reached-title">
	<div class="sets-top">
		<h2 id="reached-title">{t().reached}</h2>
		<button type="button" class="link" onclick={() => reachedList?.close()}>
			{words.close}
		</button>
	</div>
	<p>{words.reached_rule}</p>
	<ul>
		{#each rows as { name, named, total, count } (name)}
			<li class:partial={named < total} style:--share="{(named / total) * 100}%">
				<bdi>{name}</bdi>
				<span class="count">{count}</span>
			</li>
		{/each}
	</ul>
</dialog>

<dialog bind:this={dialog} onclose={closed} aria-label={t().share}>
	{#if sharing}
		<img src={sharing.preview} alt={sharing.alt} />
		<p bind:this={shareText} class="text">{sharing.text}</p>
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
