import type { Member } from './boards-client.ts';

const dayLength = 86_400_000;

export const today = () => new Date().toISOString().slice(0, 10);

export const ranked = (members: Member[], score: number[]): Member[] =>
	members
		.map((member) =>
			member.own && `${member.score}` !== `${score}` ? { ...member, score, day: today() } : member
		)
		.toSorted((one, other) => (other.score[1] ?? 0) - (one.score[1] ?? 0));

export const dayText = (day: string, english: boolean): string => {
	const ago = Math.max(0, Date.parse(today()) - Date.parse(day)) / dayLength;
	return ago < 2
		? new Intl.RelativeTimeFormat(english ? 'en' : 'he', { numeric: 'auto' }).format(-ago, 'day')
		: new Intl.DateTimeFormat(english ? 'en-GB' : 'he', {
				day: 'numeric',
				month: english ? 'short' : 'numeric',
				timeZone: 'UTC'
			}).format(Date.parse(day));
};

export const titleNames = (members: Member[], listed: string[] = []): string[] => {
	const others = members.filter(({ own }) => !own).map(({ nickname }) => nickname);
	return [...new Set([...listed, ...others])].filter((name) => others.includes(name)).slice(0, 2);
};
