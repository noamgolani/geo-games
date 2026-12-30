<script lang="ts">
	import 'maplibre-gl/dist/maplibre-gl.css';
	import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
	import { asset } from '$app/paths';
	import type { GeoJSONSource, Map } from 'maplibre-gl';
	import type { Locator } from './here.svelte.ts';
	import { cubicBezier, drawnUpTo, drying, lines, mapStyle, penWidths, wetInk } from './ink';
	import {
		addMarkImages,
		type AreaFile,
		beachLabels,
		fetchJson,
		jointsIn,
		type Landmark,
		marks,
		type openStamps,
		outlines,
		type PlaceFile,
		type Sand,
		sandsIn,
		shores,
		type Stamp
	} from './places';
	import { en, t } from './language.svelte.ts';
	import { bounds, inset, limits, type Box } from './limits';
	import type { Focus, Street, StreetFile } from './streets';
	import { mapTokens, type MapTokens } from './tokens';

	type Codes = Record<'named' | 'beaches', number[]>;
	type Props = Codes & {
		file: StreetFile;
		focus: Focus;
		stamps: Stamp[];
		here?: Pick<Locator, 'at' | 'draw'>;
		border?: [number, number][][];
		onidle: () => void;
	};
	let { file, named, beaches, focus, stamps, here, border = $bindable(), onidle }: Props = $props();

	let map: Map | undefined = $state.raw();
	let busy = $state(true);
	let sea = $state(false);
	let parks: ReturnType<typeof shores>['parks'] | undefined = $state.raw();
	let landmarks: Landmark[] = $state.raw([]);
	let sands: Sand[] = $state.raw([]);

	const padding = 24;

	const limit = (target: Map, city: Box, tokens: MapTokens) => {
		const { clientWidth, clientHeight } = target.getContainer();
		const view = limits(city, padding, clientWidth, clientHeight);
		if (view) target.setMinZoom(view.minZoom).setMaxBounds(view.maxBounds);
	};

	const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

	const drawPlaces = async (target: Map, tokens: MapTokens) => {
		addMarkImages(target, tokens);
		const places = await fetchJson<PlaceFile>('places.json');
		const shore = shores(places);
		target.getSource<GeoJSONSource>('park')?.setData({
			type: 'Feature',
			properties: {},
			geometry: { type: 'MultiPolygon', coordinates: shore.parks }
		});
		target.getSource<GeoJSONSource>('water')?.setData({
			type: 'Feature',
			properties: {},
			geometry: { type: 'MultiPolygon', coordinates: shore.rivers }
		});
		sands = sandsIn(places);
		target
			.getSource<GeoJSONSource>('beach')
			?.setData({ type: 'FeatureCollection', features: [...sands, jointsIn(places)] });
		const city = places?.features.find((feature) => feature.properties.kind === 'city');
		if (city) {
			target.getSource<GeoJSONSource>('city')?.setData(city);
			target.setPaintProperty('land', 'fill-color', tokens.outside);
			if (city.geometry.type === 'Polygon') border = city.geometry.coordinates;
		}
		if (shore.land) {
			target
				.getSource<GeoJSONSource>('land')
				?.setData({ type: 'Feature', properties: {}, geometry: shore.land });
			target.getSource<GeoJSONSource>('coast')?.setData({
				type: 'Feature',
				properties: {},
				geometry: { type: 'MultiLineString', coordinates: shore.coast }
			});
			sea = true;
		}
		landmarks = (await fetchJson<Landmark[]>('landmarks.json')) ?? [];
		await target.once('idle');
		parks = shore.parks;
	};

	let pen = 0;

	const drawPen = (target: Map, tokens: MapTokens, drawn: number) => {
		target.setPaintProperty('pen', 'line-gradient', drawnUpTo(tokens.named, drawn));
		target.setPaintProperty('pen-casing', 'line-gradient', drawnUpTo(tokens.casing, drawn));
	};

	const wetPen = (target: Map, tokens: MapTokens, wetness: number) => {
		const widths = penWidths(tokens, wetness);
		target.setPaintProperty('pen', 'line-width', widths.ink);
		target.setPaintProperty('pen-casing', 'line-width', widths.casing);
	};

	const hideInk = (target: Map, underPen: Street[]) => {
		target.removeFeatureState({ source: 'named' });
		for (const street of underPen)
			target.setFeatureState({ source: 'named', id: street.code }, { pen: true });
	};

	const draw = (target: Map, tokens: MapTokens, streets: Street[], drawOn: boolean) => {
		const own = pen;
		const ease = cubicBezier(tokens.ease);
		const drawing = drawOn ? tokens.draw : 0;
		hideInk(target, drawOn ? streets : []);
		target.getSource<GeoJSONSource>('pen')?.setData(lines(streets));
		drawPen(target, tokens, drawOn ? 0 : 1);
		wetPen(target, tokens, wetInk);
		const start = performance.now();
		let inkStillWet = drawOn;
		const step = (now: number) => {
			if (own !== pen) return;
			const elapsed = now - start;
			if (elapsed < drawing) drawPen(target, tokens, ease(elapsed / drawing));
			else if (inkStillWet) {
				inkStillWet = false;
				drawPen(target, tokens, 1);
			} else wetPen(target, tokens, drying(ease, (elapsed - drawing) / tokens.settle));
			if (elapsed < drawing + tokens.settle) {
				requestAnimationFrame(step);
				return;
			}
			hideInk(target, []);
			target.getSource<GeoJSONSource>('pen')?.setData(lines([]));
		};
		requestAnimationFrame(step);
	};

	const mount = (container: HTMLElement) => {
		let created: Map | undefined;
		let removed = false;
		const load = async () => {
			const { Map, setWorkerUrl } = await import('maplibre-gl');
			if (removed) return;
			setWorkerUrl(workerUrl);
			const tokens = mapTokens(getComputedStyle(container));
			const city = bounds(file.streets.flatMap((street) => street.lines));
			created = new Map({
				container,
				bounds: city,
				fitBoundsOptions: { padding },
				maxZoom: tokens.maxZoom,
				dragRotate: false,
				touchPitch: false,
				attributionControl: false,
				fadeDuration: still() ? 0 : 300,
				locale: { 'Map.Title': t().map_label },
				style: mapStyle(file.streets, tokens)
			});
			created.touchZoomRotate.disableRotation();
			const surface = created.getCanvasContainer();
			surface.addEventListener('pointerdown', ({ pointerId }) =>
				surface.setPointerCapture(pointerId)
			);
			limit(created, city, tokens);
			created.on('resize', ({ target }) => limit(target, city, tokens));
			Object.assign(container, { map: created });
			const shiftHatch = () => {
				if (created)
					container.style.backgroundPositionY = `${created.project(hatchAnchor).y % 5}px`;
			};
			created.once('load', () => {
				inked = tokens;
				map = created;
				shiftHatch();
				if (created) void drawPlaces(created, tokens);
			});
			created.on('move', shiftHatch);
			created.on('render', () => (busy = true));
			created.on('idle', () => (busy = false));
			created.once('idle', onidle);
		};
		void load();
		return () => {
			removed = true;
			created?.remove();
		};
	};

	const hatchAnchor: [number, number] = [34.7, 32.08];

	let inked: MapTokens | undefined;
	let shown = new Set<number>();

	$effect(() => {
		map?.getCanvas().setAttribute('aria-label', t().map_label);
	});

	$effect(() => {
		if (!map || !inked) return;
		const [target, tokens] = [map, inked];
		pen += 1;
		hideInk(target, []);
		target.getSource<GeoJSONSource>('pen')?.setData(lines([]));
		const { streets: codes, beaches: shore, stamps: stamped = [] } = focus;
		const streets = file.streets.filter((street) => codes.includes(street.code));
		const sand = shore.length > 0 ? sands.filter(({ id }) => shore.includes(id)) : [];
		if (streets.length === 0 && sand.length === 0) return;
		target.resize();
		const drawOn = streets.some((street) => !shown.has(street.code));
		const [west, south, east, north] = bounds([
			...streets.flatMap((street) => street.lines),
			...outlines(sand),
			stamped
		]);
		const edge = inset(48, target.getContainer());
		const camera = target.cameraForBounds([west, south, east, north], { padding: edge });
		const view = target.getBounds();
		const comfortable =
			view.contains([west, south]) &&
			view.contains([east, north]) &&
			target.getZoom() > (camera?.zoom ?? 0) - 1;
		if (still()) {
			if (camera && !comfortable) target.jumpTo(camera);
			return;
		}
		const own = pen;
		const begin = () => {
			if (own === pen && streets.length > 0) draw(target, tokens, streets, drawOn);
		};
		if (!camera || comfortable) {
			begin();
			return;
		}
		target.flyTo({ ...camera, duration: tokens.fly });
		target.once('moveend', begin);
	});

	$effect(() => {
		if (!map || !inked) return;
		const now = new Set(named);
		map.getSource<GeoJSONSource>('named')?.setData(
			lines(
				file.streets.filter((street) => now.has(street.code)),
				true
			)
		);
		shown = now;
	});

	$effect(() => {
		if (!map) return;
		for (const { id } of sands)
			map.setFeatureState({ source: 'beach', id }, { named: beaches.includes(id) });
	});

	$effect(() => {
		if (!map) return;
		map.getSource<GeoJSONSource>('marks')?.setData({
			type: 'FeatureCollection',
			features: [
				...marks(landmarks, new Set(named), t() === en),
				...beachLabels(sands, new Set(beaches), t() === en)
			]
		});
	});

	let placed = false;

	$effect(() => {
		if (!map || !inked) return;
		here?.draw(map, inked, here.at);
		if (here?.at && !placed) map.flyTo({ center: here.at, zoom: 15, duration: inked.fly });
		placed = here?.at !== undefined;
	});

	let stamping: Promise<ReturnType<typeof openStamps> | undefined> | undefined;

	$effect(() => {
		if (!map || !inked || !parks) return;
		const [target, tokens, lawns, latest] = [map, inked, parks, stamps];
		const open = async () => {
			const [opened, areas] = await Promise.all([
				import('./stamps'),
				fetchJson<AreaFile>('areas.json')
			]);
			return areas && opened.openStamps(target, tokens, areas, lawns);
		};
		const stamp = async () => {
			const drawStamps = await (stamping ??= open()).catch(() => null);
			if (drawStamps) drawStamps(latest);
			else stamping = undefined;
		};
		void stamp();
	});
</script>

<svelte:head>
	<link rel="preload" href={workerUrl} as="fetch" crossorigin="anonymous" />
	<link rel="preload" href={asset('places.json')} as="fetch" crossorigin="anonymous" />
	<link rel="preload" href={asset('landmarks.json')} as="fetch" crossorigin="anonymous" />
</svelte:head>

<div class="map" class:sea aria-busy={busy} {@attach mount}></div>

<style>
	.map {
		flex: 1;
		min-block-size: 0;
		background: var(--land);
	}

	.sea {
		background: repeating-linear-gradient(var(--sea-hatch) 0 1px, var(--sea-wash) 1px 5px);
	}
</style>
