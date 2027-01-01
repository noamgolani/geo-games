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

export type Point = [number, number];

export type Location = {
	secure: boolean;
	on: boolean;
	message: string;
	dots: { at: Point; x: number; y: number }[];
	drawn: number;
	view: [number, number, number];
	width: number;
};

export const mapInView = ({ visible, mapTop, mapBottom }: Screen) =>
	Math.max(0, Math.min(visible, mapBottom) - Math.max(0, mapTop));

const shifts = (before: Screen, after: Screen, when: string) => [
	after.textBox !== before.textBox &&
		`the text box jumped from ${before.textBox} px to ${after.textBox} px ${when}`,
	after.scrolled !== before.scrolled &&
		`the page scrolled from ${before.scrolled} px to ${after.scrolled} px ${when}`
];

const jumps = (typing: Screen, after: Screen) => [
	[typing, after].some(({ textBox, textBoxEnd, visible }) => textBox < 0 || textBoxEnd > visible) &&
		'the text box is not in full view above the keyboard',
	...shifts(typing, after, 'at the guess')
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

export const inside = (part: Sides, whole: Sides) =>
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

const near = (one: Point, other: Point) =>
	Math.abs(one[0] - other[0]) < 0.0005 && Math.abs(one[1] - other[1]) < 0.0005;

export const insideFaults = (
	before: Screen,
	after: Screen,
	{ secure, on, message, dots, drawn, width }: Location,
	expected: { at: Point; message: string }
) => {
	const [dot] = dots;
	return [
		!secure && 'the page is not a secure context',
		message !== expected.message && `the location says "${message}", not "${expected.message}"`,
		!on && 'the location button is not on',
		(!dot || dots.length > 1 || drawn === 0) &&
			`the map holds ${dots.length} dots and draws ${drawn}`,
		dot !== undefined &&
			!near(dot.at, expected.at) &&
			`the dot is at ${dot.at.join(', ')}, not at ${expected.at.join(', ')}`,
		dot !== undefined &&
			(dot.x < 0 ||
				dot.x > width ||
				dot.y < Math.max(0, after.mapTop) ||
				dot.y > Math.min(after.visible, after.mapBottom)) &&
			'the dot is not in the visible map',
		...shifts(before, after, 'at the location')
	].filter((fault) => fault !== false);
};

export const outsideFaults = (
	before: Screen,
	after: Screen,
	earlier: Location,
	{ on, message, dots, drawn, view }: Location,
	expected: string
) =>
	[
		message !== expected && `the location says "${message}", not "${expected}"`,
		on && 'the location button is on outside the map',
		(dots.length > 0 || drawn > 0) && 'a dot is shown outside the map',
		view.join() !== earlier.view.join() &&
			`the map moved from ${earlier.view.join(', ')} to ${view.join(', ')} outside the map`,
		...shifts(before, after, 'outside the map')
	].filter((fault) => fault !== false);

export type Shared = {
	type: string;
	bytes: number;
	width: number;
	height: number;
	text: { title: number; distance: number; word: number };
};

export const shareFaults = ({ type, bytes, width, height, text }: Shared) =>
	[
		type !== 'image/png' && `the share picture is "${type}", not a PNG file`,
		(width !== 1080 || height !== 1350) &&
			`the share picture is ${width} by ${height} px, not 1080 by 1350`,
		bytes < 50_000 && `the share picture is only ${bytes} bytes, so it is empty`,
		text.title < 1000 && `the title is missing from the share picture (${text.title} dark pixels)`,
		text.distance < 700 &&
			`the distance is missing from the share picture (${text.distance} dark pixels)`,
		text.word < 200 &&
			`the word under the count is missing from the share picture (${text.word} dark pixels)`
	].filter((fault) => fault !== false);

export type Touched = {
	zoom: number;
	limits: [smallest: number, largest: number];
	moved: Point;
	reached: [lowest: number, highest: number];
	pageZoom?: number;
	scrolled: number;
};

type Touches = Record<'spread' | 'dragged' | 'pinched' | 'smallest' | 'largest', Touched>;

const same = (one: number, two: number) => Math.abs(one - two) < 0.02;

export const touchFaults = (action: string, touches: Touches) => {
	const { spread, dragged, pinched, smallest, largest } = touches;
	const [least, most] = largest.limits;
	const [lowest, highest] = largest.reached;
	const pageZoom = largest.pageZoom ?? Number.NaN;
	const checks: [boolean, string][] = [
		[action === 'none', `the map has touch-action "${action}", not "none"`],
		[spread.zoom > least + 0.5, `two fingers apart left the map at zoom ${spread.zoom}`],
		[
			dragged.moved[0] > 30 && dragged.moved[1] > 40,
			`one finger moved the map by ${dragged.moved.join(' and ')} px, not about 60 and 80`
		],
		[same(dragged.zoom, spread.zoom), `one finger changed the zoom to ${dragged.zoom}`],
		[pinched.zoom < dragged.zoom - 0.5, `two fingers together left the zoom at ${pinched.zoom}`],
		[same(smallest.zoom, least), `the map stops at zoom ${smallest.zoom}, not at ${least}`],
		[same(largest.zoom, most), `the map stops at zoom ${largest.zoom}, not at ${most}`],
		[lowest > least - 0.02 && highest < most + 0.02, `the zoom went from ${lowest} to ${highest}`],
		[
			same(pageZoom, 1),
			Number.isNaN(pageZoom)
				? "the page's own zoom could not be read"
				: `the page itself zoomed to ${pageZoom}`
		],
		[largest.scrolled < 1, `the page itself scrolled by ${largest.scrolled} px`]
	];
	return checks.filter(([right]) => !right).map(([, fault]) => fault);
};
