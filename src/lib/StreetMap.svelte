<script lang="ts">
	import 'maplibre-gl/dist/maplibre-gl.css';
	import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
	import type {
		ExpressionSpecification,
		GeoJSONSource,
		GeoJSONSourceSpecification,
		Map,
		StyleSpecification
	} from 'maplibre-gl';
	import { t } from './language.svelte.ts';
	import type { Street, StreetFile } from './streets';

	let { file, named, focus }: { file: StreetFile; named: number[]; focus: number[] } = $props();

	let map: Map | undefined = $state.raw();
	let busy = $state(true);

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

	const lines = (streets: Street[]): GeoJSONSourceSpecification['data'] => ({
		type: 'FeatureCollection',
		features: streets.map((street) => ({
			type: 'Feature',
			id: street.code,
			properties: {},
			geometry: { type: 'MultiLineString', coordinates: street.lines }
		}))
	});

	const flash = (target: Map, streets: Street[]) =>
		target.getSource<GeoJSONSource>('flash')?.setData(lines(streets));

	const lineWidth: ExpressionSpecification = ['interpolate', ['linear'], ['zoom'], 11, 1.5, 16, 5];

	const style = (): StyleSpecification => ({
		version: 8,
		sources: {
			streets: { type: 'geojson', data: lines(file.streets) },
			flash: { type: 'geojson', data: lines([]) }
		},
		layers: [
			{ id: 'background', type: 'background', paint: { 'background-color': '#f4f4f2' } },
			{
				id: 'streets',
				type: 'line',
				source: 'streets',
				layout: { 'line-cap': 'round', 'line-join': 'round' },
				paint: { 'line-width': lineWidth, 'line-color': '#a3a3a0' }
			},
			{
				id: 'named-streets',
				type: 'line',
				source: 'streets',
				layout: { 'line-cap': 'round', 'line-join': 'round' },
				paint: {
					'line-width': lineWidth,
					'line-color': '#e8590c',
					'line-opacity': ['case', ['boolean', ['feature-state', 'named'], false], 1, 0]
				}
			},
			{
				id: 'flash',
				type: 'line',
				source: 'flash',
				layout: { 'line-cap': 'round', 'line-join': 'round' },
				paint: {
					'line-width': ['interpolate', ['linear'], ['zoom'], 11, 4, 16, 12],
					'line-color': '#e8590c'
				}
			}
		]
	});

	const mount = (container: HTMLElement) => {
		let created: Map | undefined;
		let removed = false;
		const load = async () => {
			const { Map, setWorkerUrl } = await import('maplibre-gl');
			if (removed) return;
			setWorkerUrl(workerUrl);
			created = new Map({
				container,
				bounds: bounds(file.streets),
				fitBoundsOptions: { padding: 24 },
				dragRotate: false,
				touchPitch: false,
				attributionControl: false,
				locale: { 'Map.Title': t().map_label },
				style: style()
			});
			created.touchZoomRotate.disableRotation();
			created.once('load', () => (map = created));
			created.on('render', () => (busy = true));
			created.on('idle', () => (busy = false));
		};
		void load();
		return () => {
			removed = true;
			created?.remove();
		};
	};

	const lit = new Set<number>();

	$effect(() => {
		map?.getCanvas().setAttribute('aria-label', t().map_label);
	});

	$effect(() => {
		if (!map) return;
		for (const code of named) {
			if (lit.has(code)) continue;
			lit.add(code);
			map.setFeatureState({ source: 'streets', id: code }, { named: true });
		}
	});

	$effect(() => {
		if (!map || focus.length === 0) return;
		const codes = focus;
		const streets = file.streets.filter((street) => codes.includes(street.code));
		const [west, south, east, north] = bounds(streets);
		const camera = map.cameraForBounds([west, south, east, north], { padding: 48, maxZoom: 16 });
		const view = map.getBounds();
		const comfortable =
			view.contains([west, south]) &&
			view.contains([east, north]) &&
			map.getZoom() > (camera?.zoom ?? 0) - 1;
		if (camera && !comfortable) map.flyTo({ ...camera, duration: 900 });
		flash(map, streets);
		const timer = setTimeout(flash, 1500, map, []);
		return () => clearTimeout(timer);
	});
</script>

<div class="map" aria-busy={busy} {@attach mount}></div>

<style>
	.map {
		flex: 1;
		min-block-size: 0;
	}
</style>
