import type { Matcher, Progress } from './engine';
import {
	joined,
	linkOf,
	runIn,
	type Unjoinable,
	type Unreadable,
	type Unsendable
} from './run-link';
import { enFound, heFound } from './strings';

export type Words = { he: string; en: string };
export type Choice = { label: Words; danger?: boolean; act: () => void };
export type Question = { title: Words; body: Words; choices: Choice[]; close: Words };
export type Screen = {
	ask: (question: Question) => void;
	say: (line: Words, run?: Progress) => void;
};

const damaged = {
	he: 'הקישור פגום או חלקי. העתיקו אותו שוב',
	en: 'This link is damaged or cut. Copy it again'
};
const older = {
	he: 'הקישור נוצר למפה ישנה יותר',
	en: 'This link was made for an older map'
};

const unreadable: Record<Unreadable, Words> = {
	'too long': damaged,
	alphabet: damaged,
	cut: damaged,
	altered: damaged,
	version: older,
	street: older,
	beach: older,
	apart: {
		he: 'המשחק בקישור לא עומד בכלל של מצב קשה',
		en: 'The game in this link breaks the hard mode rule'
	}
};

const unsendable: Record<Unsendable, Words> = {
	ended: {
		he: 'המשחק הזה נגמר, ואפשר להעביר רק משחק שעוד לא נגמר.',
		en: 'This game is over, and only a game still being played can move.'
	},
	apart: {
		he: 'הרחובות במשחק הזה כבר לא נוגעים כולם זה בזה, ולכן אי אפשר להעביר אותו במצב קשה.',
		en: 'The streets in this game no longer all touch, so it cannot move in hard mode.'
	}
};

const unjoinable: Record<Unjoinable, Words> = {
	ended: {
		he: 'המשחק שכאן נגמר, ולכן אי אפשר לחבר ביניהם. ',
		en: 'The game here is over, so the two cannot be joined. '
	},
	apart: {
		he: 'ביחד הרחובות לא יגעו כולם זה בזה, ולכן אי אפשר לחבר ביניהם במצב קשה. ',
		en: 'Together their streets would not all touch, so hard mode cannot join them. '
	}
};

const loaded = { he: 'המשחק מהקישור נטען', en: 'The game from the link is loaded' };
const already = { he: 'המשחק מהקישור כבר נמצא כאן', en: 'The game from the link is already here' };
const together = { he: 'שני המשחקים חוברו', en: 'The two games are joined' };

const move = { he: 'העברה למכשיר אחר', en: 'Move to another device' };
const close = { he: 'סגירה', en: 'Close' };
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
	own: Progress,
	run: Progress,
	both: ReturnType<typeof joined>,
	say: Screen['say']
): Question => {
	const why = 'refused' in both ? unjoinable[both.refused] : { he: '', en: '' };
	const replace = {
		label: { he: 'למחוק ולהחליף', en: 'Clear and replace' },
		danger: true,
		act: () => say(loaded, run)
	};
	return {
		title: run.hard
			? { he: 'כבר יש במכשיר הזה משחק במצב קשה', en: 'This device already has a hard mode game' }
			: { he: 'כבר יש משחק במכשיר הזה', en: 'This device already has a game' },
		body: {
			he: `כאן: ${heFound(own.named.length, own.beaches.length)}. בקישור: ${heFound(run.named.length, run.beaches.length)}. ${why.he}החלפה תמחק את המשחק שכאן.`,
			en: `Here: ${enFound(own.named.length, own.beaches.length)}. In the link: ${enFound(run.named.length, run.beaches.length)}. ${why.en}Replacing clears the game that is here.`
		},
		choices:
			'run' in both
				? [
						{
							label: { he: 'לחבר את שני המשחקים', en: 'Join both games' },
							act: () => say(together, both.run)
						},
						replace
					]
				: [replace],
		close: cancel
	};
};

export const arrive = (
	lookup: Matcher,
	link: string,
	ownRun: (hard: boolean) => Progress,
	{ ask, say }: Screen
) => {
	const read = runIn(lookup, link);
	if ('refused' in read) {
		say(unreadable[read.refused]);
		return;
	}
	const { run } = read;
	const own = ownRun(run.hard);
	const both = joined(lookup, own, run);
	if ('run' in both && size(both.run) === size(own)) {
		say(already);
		return;
	}
	if (!own.ended && size(own) === 0) {
		say(loaded, run);
		return;
	}
	ask(choosing(own, run, both, say));
};

export const depart = (
	lookup: Matcher,
	run: Progress,
	address: string,
	{ ask }: Pick<Screen, 'ask'>
) => {
	const result = linkOf(lookup, run);
	if ('refused' in result) {
		ask({ title: move, body: unsendable[result.refused], choices: [], close });
		return;
	}
	const url = address + result.link;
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
