<script lang="ts">
	import 'maplibre-gl/dist/maplibre-gl.css';
	import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
	import type {
		ExpressionSpecification,
		GeoJSONSource,
		LayerSpecification,
		Map,
		StyleSpecification
	} from 'maplibre-gl';
	import type { StreetFile } from './streets';

	let { file, named }: { file: StreetFile; named: number[] } = $props();

	const v = new URLSearchParams(location.search).get('v') ?? 'base';

	let map: Map | undefined = $state.raw();
	let busy = $state(true);

	const lineWidth: ExpressionSpecification = ['interpolate', ['linear'], ['zoom'], 11, 1.5, 16, 5];

	const features = (streets: StreetFile['streets']) => ({
		type: 'FeatureCollection' as const,
		features: streets.map((street) => ({
			type: 'Feature' as const,
			id: street.code,
			properties: { unscored: street.unscored === true },
			geometry: { type: 'MultiLineString' as const, coordinates: street.lines }
		}))
	});

	const layers = (): LayerSpecification[] => {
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
		if (v === 'empty') return [background];
		if (v === 'gray') return [background, gray];
		if (v === 'base')
			return [
				background,
				gray,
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
				}
			];
		const split: LayerSpecification[] = [
			gray,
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
		return v === 'nobg' ? split : [background, ...split];
	};

	const style = (): StyleSpecification => ({
		version: 8,
		sources: {
			streets: { type: 'geojson', data: features(file.streets) },
			named: { type: 'geojson', data: features([]) }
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
			const { Map, LngLatBounds, setWorkerUrl } = await import('maplibre-gl');
			if (removed) return;
			setWorkerUrl(workerUrl);
			const bounds = new LngLatBounds();
			for (const street of file.streets)
				for (const line of street.lines) for (const point of line) bounds.extend(point);
			created = new Map({
				container,
				bounds,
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
		if (v === 'base') {
			for (const code of named) {
				if (lit.has(code)) continue;
				lit.add(code);
				map.setFeatureState({ source: 'streets', id: code }, { named: true });
			}
			return;
		}
		if (v === 'empty' || v === 'gray') {
			if (named.length) map.triggerRepaint();
			return;
		}
		const codes = new Set(named);
		map
			.getSource<GeoJSONSource>('named')
			?.setData(features(file.streets.filter((street) => codes.has(street.code))));
	});
</script>

<div class="map" aria-busy={busy} {@attach mount}></div>

<style>
	.map {
		flex: 1;
		min-block-size: 0;
		background: #f4f4f2;
	}
</style>
