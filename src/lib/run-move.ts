import { type Matcher, newProgress, type Progress, union } from './engine';
import { joined, linkOf, runIn, type Unreadable } from './run-link';
import { en, enFound, he, heFound } from './later-strings';
import { loadBoards } from './moving.svelte.ts';

export type Words = { he: string; en: string; failed?: boolean };
export type Choice = { label: Words; danger?: boolean; primary?: boolean; act: () => void };
export type Question = { title: Words; body: Words; choices: Choice[]; close: Words };
export type Screen = {
	ask: (question: Question) => void;
	say: (line: Words, run?: Progress) => void;
	close: () => void;
};

const damaged = {
	he: 'הקישור פגום או חלקי. העתיקו אותו שוב',
	en: 'This link is damaged or incomplete. Copy it again.'
};
const older = {
	he: 'הקישור נוצר למפה ישנה יותר',
	en: 'This link was made for an older map'
};

const unreadable: Partial<Record<Unreadable, Words>> = {
	version: older,
	street: older,
	beach: older,
	apart: {
		he: 'המשחק בקישור לא עומד בכלל של מצב קשה',
		en: 'The game in this link breaks the hard mode rule'
	}
};

const unsendable = {
	he: 'הרחובות במשחק הזה כבר לא נוגעים כולם זה בזה, ולכן אי אפשר להעביר אותו במצב קשה.',
	en: 'The streets in this game no longer all touch, so it cannot move in hard mode.'
};

const unjoinable = {
	he: 'ביחד הרחובות לא יגעו כולם זה בזה, ולכן אי אפשר לחבר ביניהם במצב קשה. ',
	en: 'Together their streets would not all touch, so hard mode cannot combine them. '
};

const loaded = { he: 'המשחק מהקישור נטען', en: 'The game from the link is loaded' };
const already = { he: 'המשחק מהקישור כבר נמצא כאן', en: 'The game from the link is already here' };
const together = { he: 'שני המשחקים חוברו', en: 'The two games are combined' };

const move = { he: he.move, en: en.move };
const close = { he: he.close, en: en.close };
const cancel = { he: 'ביטול', en: 'Cancel' };

const ready = {
	he: 'פתחו את הקישור במכשיר השני, והמשחק ימשיך שם מאותה נקודה. מה שתמצאו כאן אחר כך לא יעבור.',
	en: 'Open the link on the other device and carry on from here. What you name here later will not move with it.'
};
const copied = {
	he: 'הקישור הועתק. שלחו אותו לעצמכם ופתחו אותו במכשיר השני.',
	en: 'Link copied. Send it to yourself and open it on the other device.'
};
const blocked = {
	he: 'הדפדפן חסם את הפעולה. נסו שוב.',
	en: 'The browser blocked that. Try again.'
};

const size = ({ named, beaches }: Progress) => named.length + beaches.length;

const choosing = (
	lookup: Matcher,
	run: Progress,
	ownRun: () => Progress,
	{ ask, say }: Pick<Screen, 'ask' | 'say'>
): Question => {
	const both = joined(lookup, ownRun(), run);
	const join = () => {
		const now = joined(lookup, ownRun(), run);
		if (now) say(together, now);
		else ask(choosing(lookup, run, ownRun, { ask, say }));
	};
	const why = both ? { he: '', en: '' } : unjoinable;
	const replace = {
		label: { he: 'למחוק ולהחליף', en: 'Clear and replace' },
		danger: true,
		act: () => {
			say(loaded, newProgress(run.hard));
			say(loaded, run);
		}
	};
	return {
		title: run.hard
			? { he: 'כבר יש במכשיר הזה משחק במצב קשה', en: 'This device already has a hard mode game' }
			: { he: 'כבר יש משחק במכשיר הזה', en: 'This device already has a game' },
		get body() {
			const { named, beaches } = ownRun();
			return {
				he: `כאן: ${heFound(named.length, beaches.length)}. בקישור: ${heFound(run.named.length, run.beaches.length)}. ${why.he}החלפה תמחק את המשחק שכאן.`,
				en: `Here: ${enFound(named.length, beaches.length)}. In the link: ${enFound(run.named.length, run.beaches.length)}. ${why.en}Replacing clears the game that is here.`
			};
		},
		choices: both
			? [
					{
						label: { he: 'לחבר את שני המשחקים', en: 'Combine both games' },
						primary: true,
						act: join
					},
					replace
				]
			: [replace],
		close: cancel
	};
};

const openBoards = async (lookup: Matcher, link: string, ownRun: (hard?: boolean) => Progress) =>
	(await loadBoards()).open(link, lookup, ownRun, linkOf);

export const arrive = (
	lookup: Matcher,
	link: string,
	ownRun: (hard?: boolean) => Progress,
	{ ask, say, close: finish }: Screen
): Promise<void> | void => {
	if (link === '') return;
	if (link.startsWith('#board')) {
		finish();
		return BOARDS ? openBoards(lookup, link, ownRun) : undefined;
	}
	const read = runIn(lookup, link);
	if ('refused' in read) {
		say(unreadable[read.refused] ?? damaged);
		return;
	}
	const { run } = read;
	const own = ownRun(run.hard);
	const both = union(own, run);
	if (size(both) === size(own)) {
		say(already);
		return;
	}
	if (size(own) === 0) {
		say(loaded, both);
		return;
	}
	ask(choosing(lookup, run, () => ownRun(run.hard), { ask, say }));
};

export const depart = (
	lookup: Matcher,
	run: Progress,
	{ ask }: Pick<Screen, 'ask'>,
	address = location.origin + location.pathname
) => {
	const link = linkOf(lookup, run);
	if (!link) {
		ask({ title: move, body: unsendable, choices: [], close });
		return;
	}
	const url = address + link;
	const copy = async () => {
		try {
			await navigator.clipboard.writeText(url);
			view(copied);
		} catch {
			view(blocked);
		}
	};
	const send = async () => {
		try {
			await navigator.share({ url });
		} catch (error) {
			if (!(error instanceof DOMException && error.name === 'AbortError')) view(blocked);
		}
	};
	const copying = { label: { he: 'העתקת הקישור', en: 'Copy link' }, act: copy };
	const sending = { label: { he: 'שליחת הקישור', en: 'Send link' }, act: send };
	const view = (body: Words) =>
		ask({
			title: move,
			body,
			choices: 'share' in navigator ? [sending, copying] : [copying],
			close
		});
	view(ready);
};
