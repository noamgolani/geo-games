export type Screen = {
	visible: number;
	textBox: number;
	textBoxEnd: number;
	scrolled: number;
	mapTop: number;
	mapBottom: number;
};

export type Box = { left: number; right: number; top: number; bottom: number; width: number };

export type Sides = { left: number; right: number; top: number; bottom: number };

export type WrongGuess = {
	message: string;
	messageBox: Sides;
	score: Sides;
	figures: Sides[];
	width: number;
};

export const mapInView = ({ visible, mapTop, mapBottom }: Screen) =>
	Math.max(0, Math.min(visible, mapBottom) - Math.max(0, mapTop));

const jumps = (typing: Screen, after: Screen) => [
	[typing, after].some(({ textBox, textBoxEnd, visible }) => textBox < 0 || textBoxEnd > visible) &&
		'the text box is not in full view above the keyboard',
	after.textBox !== typing.textBox &&
		`the text box jumped from ${typing.textBox} px to ${after.textBox} px at the guess`,
	after.scrolled !== typing.scrolled &&
		`the page scrolled from ${typing.scrolled} px to ${after.scrolled} px at the guess`
];

export const faults = (typing: Screen, named: Screen, street: Box) => {
	const start = Math.max(0, named.mapTop);
	const end = Math.min(named.visible, named.mapBottom);
	return [
		street.bottom > end && `the named street ends ${street.bottom - end} px below the visible map`,
		street.top < start && `the named street starts ${start - street.top} px above the visible map`,
		(street.left < 0 || street.right > street.width) &&
			'the named street runs off the side of the screen',
		...jumps(typing, named)
	].filter((fault) => fault !== false);
};

const inside = (part: Sides, whole: Sides) =>
	part.right > part.left &&
	part.bottom > part.top &&
	part.left >= whole.left - 1 &&
	part.right <= whole.right + 1 &&
	part.top >= whole.top - 1 &&
	part.bottom <= whole.bottom + 1;

export const wrongGuessFaults = (
	typing: Screen,
	missed: Screen,
	{ message, messageBox, score, figures, width }: WrongGuess,
	expected: string
) => {
	const seen = { left: 0, right: width, top: 0, bottom: missed.visible };
	return [
		message !== expected && `the wrong guess says "${message}", not "${expected}"`,
		!inside(messageBox, seen) && 'the message of the wrong guess is not in full view',
		(figures.length === 0 ||
			figures.some((figure) => !inside(figure, score) || !inside(figure, seen))) &&
			'the score is not in full view after the wrong guess',
		...jumps(typing, missed)
	].filter((fault) => fault !== false);
};
