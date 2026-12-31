export const fromOurPage = ({ method, url, headers }: Request): boolean =>
	method === 'POST' &&
	new URL(url).host === 'rehov.app' &&
	headers.get('Origin') === 'https://rehov.app' &&
	(headers.get('Sec-Fetch-Site') ?? 'same-origin') === 'same-origin';

export const bodyOf = async (request: Request, mostBytes: number): Promise<string> => {
	const decoder = new TextDecoder();
	let size = 0;
	let body = '';
	for await (const chunk of request.body ?? []) {
		size += chunk.length;
		if (size > mostBytes) return '';
		body += decoder.decode(chunk, { stream: true });
	}
	return body + decoder.decode();
};
