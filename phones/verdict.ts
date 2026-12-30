export type Screen = {
	visible: number;
	textBox: number;
	scrolled: number;
	mapTop: number;
	mapBottom: number;
};

export type Box = { left: number; right: number; top: number; bottom: number; width: number };

export const mapInView = ({ visible, mapTop, mapBottom }: Screen) =>
	Math.max(0, Math.min(visible, mapBottom) - Math.max(0, mapTop));

export const faults = (before: Screen, typing: Screen, named: Screen, street: Box) => {
	const end = Math.min(named.visible, named.mapBottom);
	return [
		street.bottom > end && `the named street ends ${street.bottom - end} px below the visible map`,
		street.top < named.mapTop &&
			`the named street starts ${named.mapTop - street.top} px above the map`,
		(street.left < 0 || street.right > street.width) &&
			'the named street runs off the side of the screen',
		(typing.scrolled !== 0 || named.scrolled !== 0) &&
			`the page scrolled ${Math.max(typing.scrolled, named.scrolled)} px`,
		(typing.textBox !== before.textBox || named.textBox !== before.textBox) &&
			`the text box moved from ${before.textBox} px to ${typing.textBox} px, then ${named.textBox} px`
	].filter((fault) => fault !== false);
};

export const sorted = (found: string[], known?: RegExp) => ({
	expected: found.filter((fault) => known?.test(fault)),
	fresh: found.filter((fault) => !known?.test(fault))
});
