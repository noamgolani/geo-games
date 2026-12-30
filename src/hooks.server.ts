import type { Handle } from '@sveltejs/kit/hooks';
import streetsUrl from '#static/streets.json?url&no-inline';

declare const FIRST_SCRIPT: string;

export const handle: Handle = ({ event, resolve }) =>
	resolve(event, {
		transformPageChunk: ({ html }) =>
			html
				.replace('%streets%', streetsUrl)
				.replace(/<script>.*?<\/script>/su, () => `<script>${FIRST_SCRIPT}</script>`)
	});
