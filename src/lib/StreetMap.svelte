<script lang="ts">
	import 'maplibre-gl/dist/maplibre-gl.css';
	import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
	import type {
		ExpressionSpecification,
		GeoJSONSource,
		GeoJSONSourceSpecification,
		LayerSpecification,
		Map,
		StyleSpecification
	} from 'maplibre-gl';
	import type { Street, StreetFile } from './streets';

	let { file, named, focus }: { file: StreetFile; named: number[]; focus: number[] } = $props();

	const v = new URLSearchParams(location.search).get('v') ?? 'base';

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
			properties: { unscored: street.unscored === true },
			geometry: { type: 'MultiLineString', coordinates: street.lines }
		}))
	});

	const flash = (target: Map, streets: Street[]) =>
		target.getSource<GeoJSONSource>('flash')?.setData(lines(streets));

	const lineWidth: ExpressionSpecification = ['interpolate', ['linear'], ['zoom'], 11, 1.5, 16, 5];

	const background: LayerSpecification = {
		id: 'background',
		type: 'background',
		paint: { 'background-color': '#f4f4f2' }
	};
	const gray: LayerSpecification = {
		id: 'streets',
		type: 'line',
		source: 'streets',
		layout: { 'line-cap': 'round', 'line-join': 'round' },
		paint: { 'line-width': lineWidth, 'line-color': '#a3a3a0' }
	};
	const flashLayer: LayerSpecification = {
		id: 'flash',
		type: 'line',
		source: 'flash',
		layout: { 'line-cap': 'round', 'line-join': 'round' },
		paint: {
			'line-width': ['interpolate', ['linear'], ['zoom'], 11, 4, 16, 12],
			'line-color': '#e8590c'
		}
	};
	const stateLayer: LayerSpecification = {
		id: 'named-streets',
		type: 'line',
		source: 'streets',
		layout: { 'line-cap': 'round', 'line-join': 'round' },
		paint: {
			'line-width': lineWidth,
			'line-color': '#e8590c',
			'line-opacity': ['case', ['boolean', ['feature-state', 'named'], false], 1, 0]
		}
	};
	const splitLayers: LayerSpecification[] = [
		{
			id: 'revealed-streets',
			type: 'line',
			source: 'streets',
			filter: ['==', ['get', 'unscored'], false],
			layout: { 'line-cap': 'round', 'line-join': 'round', visibility: 'none' },
			paint: { 'line-width': lineWidth, 'line-color': '#e8590c' }
		},
		{
			id: 'named-streets',
			type: 'line',
			source: 'named',
			layout: { 'line-cap': 'round', 'line-join': 'round' },
			paint: { 'line-width': lineWidth, 'line-color': '#e8590c' }
		}
	];

	const layers = (): LayerSpecification[] => {
		if (v === 'empty') return [background];
		if (v === 'base' || v === 'noflash') return [background, gray, stateLayer, flashLayer];
		return [background, gray, ...splitLayers, flashLayer];
	};

	const style = (): StyleSpecification => ({
		version: 8,
		sources: {
			streets: { type: 'geojson', data: lines(file.streets) },
			named: { type: 'geojson', data: lines([]) },
			flash: { type: 'geojson', data: lines([]) }
		},
		layers: layers()
	});

	const mount = (container: HTMLElement) => {
		if (v === 'nomap') {
			busy = false;
			return;
		}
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
				pixelRatio: v === 'px1' ? 1 : devicePixelRatio,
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
		if (!map) return;
		if (v === 'empty') {
			if (named.length) map.triggerRepaint();
			return;
		}
		if (v !== 'base' && v !== 'noflash') {
			const codes = new Set(named);
			map
				.getSource<GeoJSONSource>('named')
				?.setData(lines(file.streets.filter((street) => codes.has(street.code))));
			return;
		}
		for (const code of named) {
			if (lit.has(code)) continue;
			lit.add(code);
			map.setFeatureState({ source: 'streets', id: code }, { named: true });
		}
	});

	$effect(() => {
		if (!map || focus.length === 0 || v === 'noflash' || v === 'empty') return;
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
