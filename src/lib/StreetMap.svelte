<script lang="ts">
	import 'maplibre-gl/dist/maplibre-gl.css';
	import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
	import type {
		FilterSpecification,
		GeoJSONSource,
		GeoJSONSourceSpecification,
		Map,
		StyleSpecification
	} from 'maplibre-gl';
	import { cubicBezier, drawnUpTo, inkLayers, labelFonts, penWidths, wetInk } from './ink';
	import type { Street, StreetFile } from './streets';
	import { mapTokens, type MapTokens } from './tokens';

	let { file, named }: { file: StreetFile; named: number[] } = $props();

	let map: Map | undefined = $state.raw();
	let busy = $state(true);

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
			pen: { type: 'geojson', data: lines([]), lineMetrics: true }
		},
		'font-faces': labelFonts,
		layers: inkLayers(tokens)
	});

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
	};

	const draw = (target: Map, tokens: MapTokens, streets: Street[]) => {
		pen += 1;
		const own = pen;
		const ease = cubicBezier(tokens.ease);
		showInk(target, ['!', ['in', ['id'], ['literal', streets.map((street) => street.code)]]]);
		target.getSource<GeoJSONSource>('pen')?.setData(lines(streets));
		paintPen(target, tokens, 0, wetInk);
		const start = performance.now();
		const step = (now: number) => {
			if (own !== pen) return;
			const elapsed = now - start;
			const drawn = ease(Math.min(1, elapsed / tokens.draw));
			const settled = ease(Math.min(1, Math.max(0, elapsed - tokens.draw) / tokens.settle));
			paintPen(target, tokens, drawn, wetInk - (wetInk - 1) * settled);
			if (elapsed < tokens.draw + tokens.settle) {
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
			const { Map, LngLatBounds, setWorkerUrl } = await import('maplibre-gl');
			if (removed) return;
			setWorkerUrl(workerUrl);
			const bounds = new LngLatBounds();
			for (const street of file.streets)
				for (const line of street.lines) for (const point of line) bounds.extend(point);
			const tokens = mapTokens(getComputedStyle(container));
			created = new Map({
				container,
				bounds,
				fitBoundsOptions: { padding: 24 },
				dragRotate: false,
				touchPitch: false,
				attributionControl: false,
				style: style(tokens)
			});
			created.touchZoomRotate.disableRotation();
			created.once('load', () => {
				inked = tokens;
				map = created;
			});
			created.on('render', () => (busy = true));
			created.on('idle', () => (busy = false));
		};
		void load();
		return () => {
			removed = true;
			created?.remove();
		};
	};

	let inked: MapTokens | undefined;
	let shown: Set<number> | undefined;

	$effect(() => {
		if (!map || !inked) return;
		const now = new Set(named);
		const streets = file.streets.filter((street) => now.has(street.code));
		map.getSource<GeoJSONSource>('named')?.setData(lines(streets));
		const before = shown;
		shown = now;
		if (!before || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
		const fresh = streets.filter((street) => !before.has(street.code));
		if (fresh.length > 0) draw(map, inked, fresh);
	});
</script>

<div class="map" aria-busy={busy} {@attach mount}></div>

<style>
	.map {
		flex: 1;
		min-block-size: 0;
	}
</style>
