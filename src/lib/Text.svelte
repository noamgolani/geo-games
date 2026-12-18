<script lang="ts">
	import { en, he } from './strings.ts';

	let { of }: { of: (strings: typeof he) => string } = $props();
</script>

<span data-ui="he">{of(he)}</span><span data-ui="en">{of(en)}</span>

<style>
	:global(:root:lang(he) [data-ui='en'], :root:lang(en) [data-ui='he']) {
		display: none;
	}
</style>
