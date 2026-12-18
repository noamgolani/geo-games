export type Box = [west: number, south: number, east: number, north: number];

const tileSize = 512;
const equatorKm = 40_075.017;
const radians = Math.PI / 180;

const mercatorX = (lng: number) => (lng + 180) / 360;
const mercatorY = (lat: number) =>
	(180 - Math.log(Math.tan(Math.PI / 4 + (lat * radians) / 2)) / radians) / 360;
const lngOf = (x: number) => x * 360 - 180;
const latOf = (y: number) => (2 * Math.atan(Math.exp((180 - y * 360) * radians))) / radians - 90;

export const limits = (
	city: Box,
	marginKm: number,
	padding: number,
	width: number,
	height: number
) => {
	const [west, south, east, north] = city;
	const [left, right, top, bottom] = [
		mercatorX(west),
		mercatorX(east),
		mercatorY(north),
		mercatorY(south)
	];
	const inset = Math.min(padding, width / 4, height / 4);
	const scale = Math.min(
		(width - 2 * inset) / (right - left),
		(height - 2 * inset) / (bottom - top)
	);
	if (scale <= 0) return;
	const margin = marginKm / (equatorKm * Math.cos(((south + north) / 2) * radians));
	const [x, y] = [(left + right) / 2, (top + bottom) / 2];
	const halfWidth = Math.max(width / scale / 2, (right - left) / 2 + margin);
	const halfHeight = Math.max(height / scale / 2, (bottom - top) / 2 + margin);
	const maxBounds: Box = [
		lngOf(x - halfWidth),
		latOf(y + halfHeight),
		lngOf(x + halfWidth),
		latOf(y - halfHeight)
	];
	return { maxBounds, minZoom: Math.log2(scale / tileSize) };
};
