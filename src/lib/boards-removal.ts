import { remove, type Failure, type Member } from './boards-client.ts';

type Choice = { text: string; danger?: boolean; act: () => void };
type Asked = { title: string; line: string; choices: Choice[] };

export type Removing = {
	english: boolean;
	board: string;
	members: Member[];
	ask: (question: Asked) => void;
	attempt: (work: () => Promise<Failure | undefined>, done: string) => void;
};

const he = {
	open: 'הסרת משתתפים',
	who: 'את מי להסיר?',
	title: (name: string) => `להסיר את ${name} מהלוח?`,
	line: (name: string) =>
		`הכינוי והתוצאה של ${name} יימחקו מהלוח. אי אפשר יהיה להצטרף שוב מאותו מכשיר. המשחק של ${name} לא ישתנה.`,
	yes: 'להסיר',
	done: (name: string) => `${name} כבר לא בלוח.`
};

const en: typeof he = {
	open: 'Remove members',
	who: 'Who do you want to remove?',
	title: (name) => `Remove ${name} from the board?`,
	line: (name) =>
		`The nickname and score of ${name} will be deleted from the board. The same device can't join again. The game of ${name} will not change.`,
	yes: 'Remove',
	done: (name) => `${name} is no longer on the board.`
};

export const kept = {
	he: 'מי שיצר את הלוח יכול להסיר אתכם ממנו.',
	en: 'The person who started the board can remove you from it.'
};

export const removing = ({ english, board, members, ask, attempt }: Removing): Choice => {
	const words = english ? en : he;
	const choices = members
		.filter(({ own }) => !own)
		.map(({ nickname }) => {
			const name = `\u2068${nickname}\u2069`;
			const act = () => attempt(() => remove(board, nickname), words.done(name));
			return {
				text: name,
				act: () =>
					ask({
						title: words.title(name),
						line: words.line(name),
						choices: [{ text: words.yes, danger: true, act }]
					})
			};
		});
	return { text: words.open, act: () => ask({ title: words.open, line: words.who, choices }) };
};
