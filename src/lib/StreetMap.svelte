<script lang="ts">
	import 'maplibre-gl/dist/maplibre-gl.css';
	import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
	import { asset } from '$app/paths';
	import type {
		FilterSpecification,
		GeoJSONSource,
		GeoJSONSourceSpecification,
		Map,
		StyleSpecification
	} from 'maplibre-gl';
	import { cubicBezier, drawnUpTo, inkLayers, labelFonts, penWidths, wetInk } from './ink';
	import { coastline, land, type Landmark, marks, type PlaceFile } from './places';
	import { t } from './language.svelte.ts';
	import { limits, type Box } from './limits';
	import { en } from './strings.ts';
	import type { Street, StreetFile } from './streets';
	import { mapTokens, type MapTokens } from './tokens';

	let {
		file,
		named,
		focus,
		ended
	}: { file: StreetFile; named: number[]; focus: number[]; ended: boolean } = $props();

	let map: Map | undefined = $state.raw();
	let busy = $state(true);
	let sea = $state(false);
	let landmarks: Landmark[] = $state.raw([]);

	const padding = 24;

	const bounds = (streets: Street[]): Box => {
		let [west, south, east, north] = [Infinity, Infinity, -Infinity, -Infinity];
		for (const street of streets)
			for (const line of street.lines)
				for (const [lng, lat] of line) {
					west = Math.min(west, lng);
					south = Math.min(south, lat);
					east = Math.max(east, lng);
					north = Math.max(north, lat);
				}
		return [west, south, east, north];
	};

	const limit = (target: Map, city: Box, tokens: MapTokens) => {
		const { clientWidth, clientHeight } = target.getContainer();
		const view = limits(city, tokens.panMarginKm, padding, clientWidth, clientHeight);
		if (view) target.setMinZoom(view.minZoom).setMaxBounds(view.maxBounds);
	};

	const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

	const nothing: GeoJSONSourceSpecification['data'] = { type: 'FeatureCollection', features: [] };

	const lines = (streets: Street[], labelled = false): GeoJSONSourceSpecification['data'] => ({
		type: 'FeatureCollection',
		features: streets.map((street) => ({
			type: 'Feature',
			id: street.code,
			properties: labelled
				? { he: street.he, unscored: street.unscored ?? false }
				: { unscored: street.unscored ?? false },
			geometry: { type: 'MultiLineString', coordinates: street.lines }
		}))
	});

	const style = (tokens: MapTokens): StyleSpecification => ({
		version: 8,
		sources: {
			streets: { type: 'geojson', data: lines(file.streets), maxzoom: tokens.maxZoom },
			named: { type: 'geojson', data: lines([]), maxzoom: tokens.maxZoom },
			pen: { type: 'geojson', data: lines([]), lineMetrics: true, maxzoom: tokens.maxZoom },
			land: {
				type: 'geojson',
				data: { type: 'Feature', properties: {}, geometry: land([]).land },
				maxzoom: tokens.maxZoom
			},
			water: { type: 'geojson', data: nothing, maxzoom: tokens.maxZoom },
			coast: { type: 'geojson', data: nothing, maxzoom: tokens.maxZoom },
			marks: { type: 'geojson', data: nothing }
		},
		'font-faces': labelFonts,
		layers: inkLayers(tokens)
	});

	const markIcon = (ring: string, paper: string) => {
		const context = new OffscreenCanvas(32, 32).getContext('2d');
		if (!context) return;
		context.fillStyle = paper;
		context.strokeStyle = ring;
		context.lineWidth = 2.8;
		context.beginPath();
		context.arc(16, 16, 12, 0, 2 * Math.PI);
		context.fill();
		context.stroke();
		context.fillStyle = ring;
		context.beginPath();
		context.arc(16, 16, 4, 0, 2 * Math.PI);
		context.fill();
		return context.getImageData(0, 0, 32, 32);
	};

	const fetchJson = async <T,>(name: 'places.json' | 'landmarks.json'): Promise<T | undefined> => {
		try {
			const response = await fetch(asset(name));
			return response.ok ? await response.json() : undefined;
		} catch {
			return undefined;
		}
	};

	const drawPlaces = async (target: Map, tokens: MapTokens) => {
		for (const [name, ring] of [
			['mark-ink', tokens.named],
			['mark-pencil', tokens.unnamed]
		]) {
			const icon = markIcon(ring, tokens.paper);
			if (icon) target.addImage(name, icon, { pixelRatio: 2 });
		}
		const places = await fetchJson<PlaceFile>('places.json');
		const water = places?.features.find((feature) => feature.properties.kind === 'water');
		if (water) target.getSource<GeoJSONSource>('water')?.setData(water);
		const open = places?.features.find((feature) => feature.properties.kind === 'sea');
		if (open?.geometry.type === 'Polygon') {
			const shore = land(coastline(open.geometry.coordinates[0] ?? []));
			target
				.getSource<GeoJSONSource>('land')
				?.setData({ type: 'Feature', properties: {}, geometry: shore.land });
			target.getSource<GeoJSONSource>('coast')?.setData({
				type: 'Feature',
				properties: {},
				geometry: { type: 'LineString', coordinates: shore.coast }
			});
			sea = true;
		}
		landmarks = (await fetchJson<Landmark[]>('landmarks.json')) ?? [];
	};

	let pen = 0;

	const paintPen = (target: Map, tokens: MapTokens, drawn: number, wetness: number) => {
		const widths = penWidths(tokens, wetness);
		target.setPaintProperty('pen', 'line-gradient', drawnUpTo(tokens.named, drawn));
		target.setPaintProperty('pen-casing', 'line-gradient', drawnUpTo(tokens.casing, drawn));
		target.setPaintProperty('pen', 'line-width', widths.ink);
		target.setPaintProperty('pen-casing', 'line-width', widths.casing);
	};

	const showInk = (target: Map, filter: FilterSpecification | null) => {
		target.setFilter('ink', filter);
		target.setFilter('casing', filter);
		target.setFilter('labels', filter);
	};

	const draw = (target: Map, tokens: MapTokens, streets: Street[], drawOn: boolean) => {
		const own = pen;
		const ease = cubicBezier(tokens.ease);
		const drawing = drawOn ? tokens.draw : 0;
		showInk(target, ['!', ['in', ['id'], ['literal', streets.map((street) => street.code)]]]);
		target.getSource<GeoJSONSource>('pen')?.setData(lines(streets));
		paintPen(target, tokens, drawOn ? 0 : 1, wetInk);
		const start = performance.now();
		const step = (now: number) => {
			if (own !== pen) return;
			const elapsed = now - start;
			const drawn = drawOn ? ease(Math.min(1, elapsed / drawing)) : 1;
			const settled = ease(Math.min(1, Math.max(0, elapsed - drawing) / tokens.settle));
			paintPen(target, tokens, drawn, wetInk - (wetInk - 1) * settled);
			if (elapsed < drawing + tokens.settle) {
				requestAnimationFrame(step);
				return;
			}
			showInk(target, null);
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
			const city = bounds(file.streets);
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
				style: style(tokens)
			});
			created.touchZoomRotate.disableRotation();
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
		if (!map || !inked || focus.length === 0) return;
		const target = map;
		target.resize();
		const tokens = inked;
		const codes = focus;
		const streets = file.streets.filter((street) => codes.includes(street.code));
		const drawOn = streets.some((street) => !shown.has(street.code));
		const [west, south, east, north] = bounds(streets);
		const camera = target.cameraForBounds([west, south, east, north], { padding: 48 });
		const view = target.getBounds();
		const comfortable =
			view.contains([west, south]) &&
			view.contains([east, north]) &&
			target.getZoom() > (camera?.zoom ?? 0) - 1;
		pen += 1;
		showInk(target, null);
		target.getSource<GeoJSONSource>('pen')?.setData(lines([]));
		if (still()) {
			if (camera && !comfortable) target.jumpTo(camera);
			return;
		}
		const own = pen;
		const begin = () => {
			if (own === pen) draw(target, tokens, streets, drawOn);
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
		map.setLayoutProperty('revealed', 'visibility', ended ? 'visible' : 'none');
		map.setFilter('pencil', ended ? ['to-boolean', ['get', 'unscored']] : null);
	});

	$effect(() => {
		if (!map) return;
		map.getSource<GeoJSONSource>('marks')?.setData({
			type: 'FeatureCollection',
			features: marks(landmarks, new Set(named), t() === en, ended)
		});
	});
</script>

<div class="map" class:sea aria-busy={busy} {@attach mount}></div>

<style>
	.map {
		flex: 1;
		min-block-size: 0;
		background: var(--paper);
	}

	.sea {
		background: repeating-linear-gradient(var(--sea-hatch) 0 1px, var(--paper) 1px 5px);
	}
</style>
