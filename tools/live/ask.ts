import { answerFault, shown } from './page.ts';

export const sites = ['https://rehov.app/', 'https://geo-games.pages.dev/'];

export const log = (site: string, line: string) => {
	console.log(`${new Date().toISOString()} ${new URL(site).host} ${line}`);
};

export const ask = async (url: URL | string, type: string) => {
	try {
		const response = await fetch(url, { signal: AbortSignal.timeout(10_000) });
		const body = await response.text();
		const fault = answerFault(
			{ status: response.status, type: response.headers.get('content-type') ?? '' },
			type
		);
		const ray = shown(response.headers.get('cf-ray'));
		return { body, fault: fault && `${new URL(url).pathname} ${fault}, ray ${ray}` };
	} catch (error) {
		return {
			body: '',
			fault: `${new URL(url).pathname} gave no answer: ${shown(String(error))}`
		};
	}
};
