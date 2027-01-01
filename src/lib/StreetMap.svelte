<script module lang="ts">
	export { startMapLibrary } from './map-library.ts';
	export { fetchAreas } from './places';
</script>

<script lang="ts">
	import type { GeoJSONSource, Map } from 'maplibre-gl';
	import type { Locator } from './here.svelte.ts';
	import { cubicBezier, drawPen, drying, lines, mapStyle, wetInk, wetPen } from './ink';
	import {
		addMarkImages,
		beachLabels,
		edgesIn,
		fetchAreas,
		firstPlaces,
		fetchTrees,
		ground,
		hideCutNames,
		jointsIn,
		landmarksUrl,
		type Landmark,
		mainMatch,
		marks,
		placeOf,
		placesUrl,
		type openStamps,
		type Sand,
		sandsIn,
		shores,
		type Stamp,
		type treesOn
	} from './places';
	import { en, t } from './language.svelte.ts';
	import { bounds, inset, limits, type Box, underPlaque } from './limits';
	import type { Focus, Street, StreetFile } from './streets';
	import { mapLibrary, workerUrl } from './map-library.ts';
	import { mapTokens, type MapTokens } from './tokens';
	import { heldBack, workerCase } from './worker-case';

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
	let awake: Stamp[] = $state.raw([]);
	let sands: Sand[] = $state.raw([]);
	let trees: ((street: Street) => ReturnType<typeof treesOn>) | undefined = $state.raw();

	const padding = 24;
	const wakingZoom = 14.9;

	const limit = (target: Map, city: Box) => {
		const { clientWidth, clientHeight } = target.getContainer();
		const view = limits(city, padding, clientWidth, clientHeight);
		if (view) target.setMinZoom(view.minZoom).setMaxBounds(view.maxBounds);
	};

	const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

	let labelled = '';

	const labels = () => [
		...marks(landmarks, new Set(named), t() === en, awake),
		...beachLabels(sands, new Set(beaches), t() === en)
	];

	const firstDrawing = async (tokens: MapTokens, library: ReturnType<typeof mapLibrary>) => {
		const [places, spots = []] = await firstPlaces(library);
		const shore = shores(places);
		const city = placeOf(places, 'city');
		landmarks = spots;
		sands = sandsIn(places);
		parks = shore.parks;
		const features = labels();
		labelled = JSON.stringify(features);
		return {
			sea: shore.land !== undefined,
			edge: city?.geometry.type === 'Polygon' ? city.geometry.coordinates : undefined,
			style: mapStyle(file.streets, tokens, city ? tokens.outside : tokens.paper, {
				ground: ground(places, shore).features,
				beach: [...sands, ...edgesIn(places), jointsIn(places)],
				marks: features
			})
		};
	};

	let pen = 0;

	const hideInk = (target: Map, underPen: Street[]) => {
		target.removeFeatureState({ source: 'named' });
		for (const street of underPen)
			target.setFeatureState({ source: 'named', id: street.code }, { pen: true });
	};

	let penDown = false;

	const lift = (target: Map) => {
		penDown = false;
		hideInk(target, []);
		target.getSource<GeoJSONSource>('pen')?.setData(lines([]));
	};

	const draw = (target: Map, tokens: MapTokens, streets: Street[], drawOn: boolean) => {
		const own = pen;
		const ease = cubicBezier(tokens.ease);
		const drawing = drawOn ? tokens.draw : 0;
		penDown = true;
		hideInk(target, drawOn ? streets : []);
		target.getSource<GeoJSONSource>('pen')?.setData(lines(streets));
		drawPen(target, tokens, drawOn ? 0 : 1);
		wetPen(target, tokens, wetInk);
		const start = performance.now();
		let inkStillWet = drawOn;
		const step = (now: number) => {
			if (own !== pen) return;
			const elapsed = now - start;
			const moving = elapsed < drawing + tokens.settle;
			if (elapsed < drawing) drawPen(target, tokens, ease(elapsed / drawing));
			else if (inkStillWet) {
				inkStillWet = false;
				drawPen(target, tokens, 1);
			} else {
				const wetness = drying(ease, (elapsed - drawing) / tokens.settle);
				wetPen(target, tokens, wetness, moving ? undefined : 0);
			}
			if (moving) requestAnimationFrame(step);
			else lift(target);
		};
		requestAnimationFrame(step);
	};

	const mount = (container: HTMLElement) => {
		let created: Map | undefined;
		let removed = false;
		const load = async () => {
			const tokens = mapTokens(getComputedStyle(container));
			const library = mapLibrary(container);
			const [Map, first] = await heldBack(Promise.all([library, firstDrawing(tokens, library)]));
			if (removed) return;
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
				style: first.style
			});
			created.touchZoomRotate.disableRotation();
			const grip = created.getCanvasContainer();
			grip.addEventListener('pointerdown', ({ pointerId }) => grip.setPointerCapture(pointerId));
			limit(created, city);
			created.on('resize', ({ target }) => limit(target, city));
			Object.assign(container, { map: created });
			const shiftHatch = (target: Map) => {
				container.style.backgroundPositionY = `${target.project(hatchAnchor).y % 5}px`;
			};
			created.once('style.load', ({ target }) => {
				addMarkImages(target, tokens);
				hideCutNames(target);
				inked = tokens;
				map = target;
				border = first.edge;
				sea = first.sea;
				shiftHatch(target);
			});
			created.on('move', ({ target }) => shiftHatch(target));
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
		if (penDown) lift(target);
		const { streets: codes, beaches: shore, added, stamps: stamped = [], quiet } = focus;
		const streets = file.streets.filter((street) => codes.includes(street.code));
		const sand = shore.length > 0 ? sands.filter(({ id }) => shore.includes(id)) : [];
		const guessed = streets.length + sand.length > 0;
		if (!guessed && stamped.length === 0) return;
		const box = target.getContainer();
		const canvas = target.getCanvas();
		if (canvas.clientWidth !== box.clientWidth || canvas.clientHeight !== box.clientHeight)
			target.resize();
		const drawOn = streets.some((street) => !shown.has(street.code));
		const [west, south, east, north] = bounds([...mainMatch(streets, sand, added), stamped]);
		const edge = inset(48, box);
		const bottom = inset(document.querySelector('.typing .here') ? 72 : 48, box);
		const top = stamped.length > 0 ? underPlaque(box) : 0;
		const camera = target.cameraForBounds([west, south, east, north], {
			padding: { top: Math.max(edge, top), bottom, left: edge, right: edge },
			maxZoom: stamped.length > 0 ? wakingZoom : tokens.maxZoom
		});
		const view = target.getBounds();
		const comfortable =
			(guessed || quiet) &&
			view.contains([west, south]) &&
			view.contains([east, north]) &&
			(top === 0 || target.project([west, north]).y >= top) &&
			target.getZoom() > (camera?.zoom ?? 0) - 1;
		if (still()) {
			if (camera && !comfortable) target.jumpTo(camera);
			return;
		}
		const own = pen;
		const begin = () => {
			if (own === pen && !quiet && streets.length > 0) draw(target, tokens, streets, drawOn);
		};
		if (!camera || comfortable) return begin();
		target.flyTo({ ...camera, duration: tokens.fly });
		target.once('moveend', begin);
	});

	$effect(() => {
		if (!map || !inked) return;
		shown = new Set(named);
		const ink = file.streets.filter((street) => shown.has(street.code));
		const features = [...lines(ink, true).features, ...ink.flatMap((road) => trees?.(road) ?? [])];
		map.getSource<GeoJSONSource>('named')?.setData({ type: 'FeatureCollection', features });
	});

	$effect(() => {
		if (!map) return;
		for (const { id } of sands) {
			const place = { source: 'beach', id };
			const inInk = beaches.includes(id);
			if (Boolean(map.getFeatureState(place)['named']) !== inInk)
				map.setFeatureState(place, { named: inInk });
		}
	});

	$effect(() => {
		if (!map) return;
		const features = labels();
		const latest = JSON.stringify(features);
		if (latest === labelled) return;
		labelled = latest;
		map.getSource<GeoJSONSource>('marks')?.setData({ type: 'FeatureCollection', features });
	});

	let placed = false;

	$effect(() => {
		if (!map || !inked) return;
		here?.draw(map, inked, here.at);
		if (here?.at && !placed) map.flyTo({ center: here.at, zoom: 15, duration: inked.fly });
		placed = here?.at !== undefined;
	});

	let online = $state(0);
	let stamping: Promise<ReturnType<typeof openStamps> | undefined> | undefined;

	$effect(() => {
		if (!map || !inked || !parks) return;
		const [target, tokens, lawns, latest] = [map, inked, parks, stamps, online];
		const open = async () => {
			const [{ openStamps, treesOn }, areas, gaps] = await Promise.all([
				import('./awake.ts'),
				fetchAreas(),
				fetchTrees()
			]);
			trees = gaps && ((street) => treesOn(street, gaps));
			return areas && openStamps(target, tokens, areas, lawns);
		};
		const stamp = async () => {
			const drawStamps = await (stamping ??= open()).catch(() => null);
			drawStamps?.(latest);
			if (drawStamps) awake = latest;
			else stamping = undefined;
		};
		void stamp();
	});
</script>

<svelte:head>
	<link rel="preload" href={placesUrl} as="fetch" />
	<link rel="preload" href={landmarksUrl} as="fetch" />
	{#if workerCase === 'D'}
		<link rel="preload" href={workerUrl} as="fetch" />
	{:else}
		<link rel="preload" href={workerUrl} as="fetch" crossorigin="anonymous" />
	{/if}
</svelte:head>

<svelte:window ononline={() => (online += 1)} />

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
