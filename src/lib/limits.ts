export type Box = [west: number, south: number, east: number, north: number];

export const bounds = (lines: [number, number][][]): Box => {
	let [west, south, east, north] = [Infinity, Infinity, -Infinity, -Infinity];
	for (const line of lines)
		for (const [lng, lat] of line) {
			west = Math.min(west, lng);
			south = Math.min(south, lat);
			east = Math.max(east, lng);
			north = Math.max(north, lat);
		}
	return [west, south, east, north];
};

export const kmPerDegree = 111.32;

const tileSize = 512;
const radians = Math.PI / 180;

const mercatorX = (lng: number) => (lng + 180) / 360;
const mercatorY = (lat: number) =>
	(180 - Math.log(Math.tan(Math.PI / 4 + (lat * radians) / 2)) / radians) / 360;
const lngOf = (x: number) => x * 360 - 180;
const latOf = (y: number) => (2 * Math.atan(Math.exp((180 - y * 360) * radians))) / radians - 90;

export const inset = (padding: number, map: Pick<HTMLElement, 'clientWidth' | 'clientHeight'>) =>
	Math.min(padding, map.clientWidth / 4, map.clientHeight / 4);

export const limits = (city: Box, padding: number, width: number, height: number) => {
	const [west, south, east, north] = city;
	const left = mercatorX(west);
	const right = mercatorX(east);
	const top = mercatorY(north);
	const bottom = mercatorY(south);
	const edge = inset(padding, { clientWidth: width, clientHeight: height });
	const scale = Math.min((width - 2 * edge) / (right - left), (height - 2 * edge) / (bottom - top));
	if (scale <= 0) return;
	const x = (left + right) / 2;
	const y = (top + bottom) / 2;
	const halfWidth = width / scale / 2;
	const halfHeight = height / scale / 2;
	const maxBounds: Box = [
		lngOf(x - halfWidth),
		latOf(y + halfHeight),
		lngOf(x + halfWidth),
		latOf(y - halfHeight)
	];
	return { maxBounds, minZoom: Math.log2(scale / tileSize) };
};

export const underPlaque = (box: HTMLElement) => {
	const plaque = document.querySelector('.plaque')?.getBoundingClientRect();
	if (!plaque) return 0;
	return Math.min(plaque.bottom - box.getBoundingClientRect().top + 8, box.clientHeight / 2);
};
