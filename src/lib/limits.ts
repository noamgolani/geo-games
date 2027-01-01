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

const mercator = (lat: number) => Math.log(Math.tan(Math.PI / 4 + (lat * radians) / 2)) / radians;
const latOf = (y: number) => (2 * Math.atan(Math.exp(y * radians))) / radians - 90;

export const inset = (padding: number, map: Pick<HTMLElement, 'clientWidth' | 'clientHeight'>) =>
	Math.min(padding, map.clientWidth / 4, map.clientHeight / 4);

export const limits = (city: Box, padding: number, width: number, height: number) => {
	const [west, south, east, north] = city;
	const top = mercator(north);
	const bottom = mercator(south);
	const edge = inset(padding, { clientWidth: width, clientHeight: height });
	const scale = Math.min((width - 2 * edge) / (east - west), (height - 2 * edge) / (top - bottom));
	if (scale <= 0) return;
	const x = (west + east) / 2;
	const y = (top + bottom) / 2;
	const halfWidth = width / scale / 2;
	const halfHeight = height / scale / 2;
	const maxBounds: Box = [
		x - halfWidth,
		latOf(y - halfHeight),
		x + halfWidth,
		latOf(y + halfHeight)
	];
	return { maxBounds, minZoom: Math.log2((scale * 360) / tileSize) };
};

export const underPlaque = (box: HTMLElement) => {
	const plaque = document.querySelector('.plaque')?.getBoundingClientRect();
	if (!plaque) return 0;
	return Math.min(plaque.bottom - box.getBoundingClientRect().top + 8, box.clientHeight / 2);
};
