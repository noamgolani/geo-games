import { missText } from './miss-text.ts';

export const whenIdle = (work: () => void) => (globalThis.requestIdleCallback ?? setTimeout)(work);

export const beaconTokens = new Map([
	['rehov.app', ''],
	['geo-games.pages.dev', '']
]);

export const startBeacon = () => {
	const token = beaconTokens.get(location.hostname);
	if (!token) return;
	const beacon = document.createElement('script');
	beacon.src = 'https://static.cloudflareinsights.com/beacon.min.js';
	beacon.dataset.cfBeacon = JSON.stringify({ token });
	document.body.append(beacon);
};

export const countingMisses = false;

export const missesNote = {
	he: 'ניחושים שלא זיהינו נשלחים אלינו כדי שנשלים שמות חסרים. אנחנו שומרים רק את הטקסט, השפה והמצב, למשך 8 ימים. נא לא להקליד פרטים אישיים.',
	en: "Guesses we don't recognise are sent to us, to help us add missing names. We keep only the text, the language and the mode, for 8 days. Please don't type personal details."
};

const perRequest = 10;

const mostWaiting = 30;

export const missCounter = (
	page: Pick<Document, 'visibilityState' | 'addEventListener'>,
	hostname: string,
	player: { globalPrivacyControl?: boolean; doNotTrack?: string | null },
	send: (body: string) => void,
	on: boolean = countingMisses
) => {
	if (!on || hostname !== 'rehov.app') return;
	if (player.globalPrivacyControl === true || player.doNotTrack === '1') return;
	const seen = new Set<string>();
	const waiting: string[] = [];
	page.addEventListener('visibilitychange', () => {
		if (page.visibilityState !== 'hidden') return;
		while (waiting.length > 0) send(waiting.splice(0, perRequest).join('\n'));
	});
	return (typed: string, language: string, mode: string) => {
		const text = missText(typed);
		if (text === undefined || seen.has(text) || waiting.length === mostWaiting) return;
		seen.add(text);
		waiting.push([language, mode, text].join('\t'));
	};
};

export const startCounting = (noteDismissed: boolean) => {
	const count = missCounter(document, location.hostname, navigator, (body) => {
		navigator.sendBeacon('/api/misses', body);
	});
	if (count && !noteDismissed) delete document.documentElement.dataset.note;
	return (
		count &&
		((typed: string, mode: string) =>
			whenIdle(() => count(typed, document.documentElement.lang, mode)))
	);
};
