import type { GeoJSONSource, Map } from 'maplibre-gl';
import type { Words } from './run-move';
import { en, he } from './strings.ts';
import type { MapTokens } from './tokens';

type Point = [number, number];

const slack = 0.0003;

const inside = ([x, y]: Point, rings: Point[][]) => {
	let within = false;
	for (const ring of rings)
		for (const [index, [toX, toY]] of ring.entries()) {
			const [fromX, fromY] = ring[index - 1] ?? [toX, toY];
			if (fromY > y !== toY > y && x < fromX + ((y - fromY) * (toX - fromX)) / (toY - fromY))
				within = !within;
		}
	return within;
};

export const onTheMap = ([x, y]: Point, rings: Point[][]) =>
	[0, slack, -slack].some((step) => inside([x + step, y], rings) || inside([x, y + step], rings));

const precise = { enableHighAccuracy: true, timeout: 15_000 };

const watching = (live: (id: number) => boolean, found: PositionCallback, lost: () => void) => {
	let usable = false;
	let timer: ReturnType<typeof setTimeout> | undefined;
	const id: number = navigator.geolocation.watchPosition(
		(position) => {
			if (!live(id)) return;
			timer ??= setTimeout(() => {
				if (live(id) && !usable) lost();
			}, precise.timeout);
			if (position.coords.accuracy > 100) return;
			usable = true;
			found(position);
		},
		() => {
			if (live(id)) lost();
		},
		precise
	);
	return id;
};

export const locator = (border: () => Point[][], say: (line?: Words) => void) => {
	let at: Point | undefined = $state.raw();
	let watch: number | undefined = $state.raw();

	const tell = (line: 'here_wait' | 'here_found' | 'here_outside' | 'here_lost') =>
		say({ he: he[line], en: en[line] });

	const stop = () => {
		if (watch === undefined) return;
		navigator.geolocation.clearWatch(watch);
		watch = undefined;
		at = undefined;
		say();
	};

	const found = ({ coords }: GeolocationPosition) => {
		const point: Point = [coords.longitude, coords.latitude];
		if (!onTheMap(point, border())) {
			stop();
			tell('here_outside');
			return;
		}
		if (!at) tell('here_found');
		at = point;
	};

	const lost = () => {
		stop();
		tell('here_lost');
	};

	return {
		get at() {
			return at;
		},
		get on() {
			return watch !== undefined;
		},
		stop,
		toggle: () => {
			if (watch !== undefined) {
				stop();
				return;
			}
			tell('here_wait');
			watch = watching((id) => id === watch, found, lost);
		}
	};
};

export const drawHere = (target: Map, tokens: MapTokens, at?: Point) => {
	if (at && !target.getSource('here')) {
		target.addSource('here', { type: 'geojson', data: { type: 'MultiPoint', coordinates: [] } });
		target.addLayer({
			id: 'here',
			type: 'circle',
			source: 'here',
			paint: {
				'circle-radius': 8,
				'circle-color': tokens.here,
				'circle-stroke-width': 3,
				'circle-stroke-color': tokens.paper
			}
		});
	}
	target
		.getSource<GeoJSONSource>('here')
		?.setData({ type: 'MultiPoint', coordinates: at ? [at] : [] });
};
