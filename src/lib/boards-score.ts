import { sendScore } from './boards-client.ts';
import { loadProgress, type Progress, progressKey, type StreetFile } from './engine.ts';
import { readSaved } from './saved.ts';

const pause = 120_000;

const shortest = 100_000;

export const totalsOf = ({ streets }: Pick<StreetFile, 'streets'>, { named }: Progress) => {
	const codes = new Set(named);
	const scored = streets.filter(({ code }) => codes.has(code));
	return [scored.length, Math.round(scored.reduce((sum, { km }) => sum + km, 0) * 1000)];
};

export const savedScore = (file: Pick<StreetFile, 'streets'>) =>
	[false, true].flatMap((hard) =>
		totalsOf(file, loadProgress(file, readSaved(progressKey(hard)), hard))
	);

let keeping = false;

export const keepSending = (file: Pick<StreetFile, 'streets'>) => {
	if (keeping) return;
	keeping = true;
	let last = '';
	let at = 0;
	const send = () => {
		if (readSaved('boards-sent') === null) return;
		const score = savedScore(file);
		if (`${score}` === last && Date.now() - at < shortest) return;
		last = `${score}`;
		at = Date.now();
		void sendScore(score);
	};
	document.addEventListener('visibilitychange', send);
	setInterval(() => {
		if (document.visibilityState !== 'hidden') send();
	}, pause);
	send();
};
