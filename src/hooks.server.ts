import type { Handle } from '@sveltejs/kit/hooks';
import streetsUrl from '#static/streets.json?url&no-inline';

export const handle: Handle = ({ event, resolve }) =>
	resolve(event, {
		transformPageChunk: ({ html }) => html.replace('%streets%', streetsUrl)
	});
