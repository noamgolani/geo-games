<script lang="ts">
	import { showing } from './language.svelte.ts';
	import { en, he } from './strings.ts';

	let { of }: { of: (strings: typeof he) => string } = $props();
</script>

{#if showing('he')}
	<span data-ui="he">{of(he)}</span>
{/if}
{#if showing('en')}
	<span data-ui="en">{of(en)}</span>
{/if}

<style>
	:global(
		:root:lang(he) :is([data-ui='en'], .unloaded [lang='en']),
		:root:lang(en) :is([data-ui='he'], .unloaded [lang='he'])
	) {
		display: none;
	}
</style>
