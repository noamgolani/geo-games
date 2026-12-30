export type Screen = {
	visible: number;
	textBox: number;
	textBoxEnd: number;
	scrolled: number;
	mapTop: number;
	mapBottom: number;
};

export type Box = { left: number; right: number; top: number; bottom: number; width: number };

export const mapInView = ({ visible, mapTop, mapBottom }: Screen) =>
	Math.max(0, Math.min(visible, mapBottom) - Math.max(0, mapTop));

export const faults = (typing: Screen, named: Screen, street: Box) => {
	const start = Math.max(0, named.mapTop);
	const end = Math.min(named.visible, named.mapBottom);
	return [
		street.bottom > end && `the named street ends ${street.bottom - end} px below the visible map`,
		street.top < start && `the named street starts ${start - street.top} px above the visible map`,
		(street.left < 0 || street.right > street.width) &&
			'the named street runs off the side of the screen',
		[typing, named].some(
			({ textBox, textBoxEnd, visible }) => textBox < 0 || textBoxEnd > visible
		) && 'the text box is not in full view above the keyboard',
		named.textBox !== typing.textBox &&
			`the text box jumped from ${typing.textBox} px to ${named.textBox} px at the guess`,
		named.scrolled !== typing.scrolled &&
			`the page scrolled from ${typing.scrolled} px to ${named.scrolled} px at the guess`
	].filter((fault) => fault !== false);
};
