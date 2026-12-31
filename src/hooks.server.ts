import type { Handle } from '@sveltejs/kit/hooks';
import { beachesIn, packBeaches } from '#lib/beaches.ts';
import placesText from '#static/places.json?raw';
import streetsUrl from '#static/streets.json?url&no-inline';

declare const FIRST_SCRIPT: string;

const beaches = packBeaches(beachesIn(JSON.parse(placesText)))
	.replaceAll('&', '&amp;')
	.replaceAll('"', '&quot;');

export const handle: Handle = ({ event, resolve }) =>
	resolve(event, {
		transformPageChunk: ({ html }) =>
			html
				.replaceAll(/(?<=>)\n\s+(?=<)|\n\t+(?=\/>)/gu, '')
				.replaceAll(/\n\t+(?=\w+=")/gu, ' ')
				.replace('%streets%', streetsUrl)
				.replace('%beaches%', () => beaches)
				.replace(/<script>.*?<\/script>/su, () => `<script>${FIRST_SCRIPT}</script>`)
	});
