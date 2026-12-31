<script lang="ts">
	import type { Member } from './boards-client.ts';
	import { dayText } from './boards-rank.ts';
	import { cityTotals } from './boards-rules.ts';
	import type { he } from './boards-strings.ts';
	import { en, t } from './language.svelte.ts';

	let { members, words, top }: { members: Member[]; words: typeof he; top: number } = $props();

	const columns = '24px minmax(0, 1fr) 88px 88px';

	const cells = ([streets = 0, metres = 0]: number[]) =>
		t()
			.score_cells(metres / 1000, (metres / cityTotals.metres) * 100, streets, cityTotals.streets)
			.map(([figure]) => figure);

	const km = $derived(t().score_cells(0, 0, 0, 0)[0]?.[1]);
	const modes = $derived([words.normal, t().hard_mode]);
</script>

<div role="table" aria-labelledby="boards-title" style:font="var(--type-unit)">
	<div
		role="row"
		style:display="grid"
		style:grid-template-columns={columns}
		style:gap="0 var(--space-2)"
		style:position="sticky"
		style:z-index="1"
		style:inset-block-start="{top}px"
		style:padding-block="var(--space-3) var(--space-2)"
		style:background="var(--sheet)"
		style:border-block-end="var(--border-rule)"
		style:color="var(--ink-muted)"
	>
		<span role="columnheader" aria-label={words.place}></span>
		<span role="columnheader">
			<b style:display="block" style:color="var(--ink)">{words.name}</b>
			{words.changed}
		</span>
		{#each modes as mode (mode)}
			<span role="columnheader" style:text-align="right">
				<b style:display="block" style:color="var(--ink)">{mode}</b>
				{km}<br />{words.rest}
			</span>
		{/each}
	</div>
	<ul role="rowgroup">
		{#each members as { nickname, own, day, score }, index (nickname)}
			<li role="row" style:--share="{((score[1] ?? 0) / cityTotals.metres) * 100}%">
				<div
					role="none"
					style:display="grid"
					style:grid-template-columns={columns}
					style:gap="0 var(--space-2)"
					style:margin-inline={own ? 'calc(-1 * var(--space-2))' : undefined}
					style:padding="var(--space-3) {own ? 'var(--space-2)' : 0}"
					style:background={own ? 'var(--awake)' : undefined}
					style:color="var(--ink-muted)"
				>
					<span role="cell" style:line-height="23px">{index + 1}</span>
					<span role="rowheader" style:overflow-wrap="anywhere" style:word-spacing="var(--space-1)">
						<bdi
							style:color="var(--ink)"
							style:font="var(--type-title)"
							style:word-spacing="normal"
						>
							{nickname}
						</bdi>
						{#if own}
							<b
								style:display="inline-block"
								style:padding-inline="6px"
								style:color="var(--ink)"
								style:border="var(--border-rule)"
								style:border-radius="var(--radius)"
							>
								{words.you}
							</b>
						{/if}
						<span style:display="block" style:word-spacing="normal">
							{dayText(day, t() === en)}
						</span>
					</span>
					{#each modes as mode, at (mode)}
						{@const [length, share, streets] = cells(score.slice(at * 2))}
						{@const empty = at > 0 && !score[at * 2]}
						<span
							role="cell"
							aria-label={empty ? words.none : undefined}
							style:text-align="right"
							style:white-space="nowrap"
						>
							<b
								style:display="block"
								style:color="var(--ink)"
								style:font="var(--type-button)"
								style:line-height="23px"
							>
								{empty ? '–' : length}
							</b>
							{empty ? '' : `${streets} · ${share}`}
						</span>
					{/each}
				</div>
			</li>
		{/each}
	</ul>
</div>
