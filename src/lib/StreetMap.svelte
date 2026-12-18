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
	import { drawings, point } from './marks';
	import { coastline, land, type Landmark, marks, type PlaceFile } from './places';
	import { t } from './language.svelte.ts';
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

	const bounds = (streets: Street[]): [number, number, number, number] => {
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

	const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

	const nothing: GeoJSONSourceSpecification['data'] = { type: 'FeatureCollection', features: [] };

	const lines = (streets: Street[]): GeoJSONSourceSpecification['data'] => ({
		type: 'FeatureCollection',
		features: streets.map((street) => ({
			type: 'Feature',
			id: street.code,
			properties: { he: street.he, unscored: street.unscored ?? false },
			geometry: { type: 'MultiLineString', coordinates: street.lines }
		}))
	});

	const style = (tokens: MapTokens): StyleSpecification => ({
		version: 8,
		sources: {
			streets: { type: 'geojson', data: lines(file.streets) },
			named: { type: 'geojson', data: lines([]) },
			pen: { type: 'geojson', data: lines([]), lineMetrics: true },
			land: {
				type: 'geojson',
				data: { type: 'Feature', properties: {}, geometry: land([]).land }
			},
			water: { type: 'geojson', data: nothing },
			city: { type: 'geojson', data: nothing },
			coast: { type: 'geojson', data: nothing },
			marks: { type: 'geojson', data: nothing }
		},
		'font-faces': labelFonts,
		layers: inkLayers(tokens)
	});

	const markIcon = (drawing: string, ink: string, paper: string) => {
		const context = new OffscreenCanvas(48, 48).getContext('2d');
		if (!context) return;
		context.scale(2, 2);
		context.fillStyle = paper;
		context.beginPath();
		context.arc(12, 12, 11.5, 0, 2 * Math.PI);
		context.fill();
		context.strokeStyle = ink;
		context.lineWidth = 1.6;
		context.lineCap = 'round';
		context.lineJoin = 'round';
		context.stroke(new Path2D(drawing));
		return context.getImageData(0, 0, 48, 48);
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
		for (const [name, drawing] of [['point', point], ...Object.entries(drawings)])
			for (const [tone, ink] of [
				['ink', tokens.named],
				['pencil', tokens.unnamed]
			]) {
				const icon = markIcon(drawing, ink, tokens.paper);
				if (icon) target.addImage(`mark-${name}-${tone}`, icon, { pixelRatio: 2 });
			}
		const places = await fetchJson<PlaceFile>('places.json');
		const water = places?.features.find((feature) => feature.properties.kind === 'water');
		if (water) target.getSource<GeoJSONSource>('water')?.setData(water);
		const city = places?.features.find((feature) => feature.properties.kind === 'city');
		if (city) {
			target.getSource<GeoJSONSource>('city')?.setData(city);
			target.setPaintProperty('land', 'fill-color', tokens.outside);
		}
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

	const drawPen = (target: Map, tokens: MapTokens, drawn: number) => {
		target.setPaintProperty('pen', 'line-gradient', drawnUpTo(tokens.named, drawn));
		target.setPaintProperty('pen-casing', 'line-gradient', drawnUpTo(tokens.casing, drawn));
	};

	const wetPen = (target: Map, tokens: MapTokens, wetness: number) => {
		const widths = penWidths(tokens, wetness);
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
			} else
				wetPen(
					target,
					tokens,
					wetInk - (wetInk - 1) * ease(Math.min(1, (elapsed - drawing) / tokens.settle))
				);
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
			created = new Map({
				container,
				bounds: bounds(file.streets),
				fitBoundsOptions: { padding: 24 },
				dragRotate: false,
				touchPitch: false,
				attributionControl: false,
				fadeDuration: still() ? 0 : 300,
				locale: { 'Map.Title': t().map_label },
				style: style(tokens)
			});
			created.touchZoomRotate.disableRotation();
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
		const tokens = inked;
		const codes = focus;
		const streets = file.streets.filter((street) => codes.includes(street.code));
		const drawOn = streets.some((street) => !shown.has(street.code));
		const [west, south, east, north] = bounds(streets);
		const camera = target.cameraForBounds([west, south, east, north], { padding: 48, maxZoom: 16 });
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
		map
			.getSource<GeoJSONSource>('named')
			?.setData(lines(file.streets.filter((street) => now.has(street.code))));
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
