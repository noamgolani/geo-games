<script lang="ts">
	import 'maplibre-gl/dist/maplibre-gl.css';
	import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
	import type { Map } from 'maplibre-gl';
	import type { StreetFile } from './streets';

	let { file, named }: { file: StreetFile; named: number[] } = $props();

	let map: Map | undefined = $state.raw();

	const mount = (container: HTMLElement) => {
		let created: Map | undefined;
		let removed = false;
		void import('maplibre-gl').then(({ Map, LngLatBounds, setWorkerUrl }) => {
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
				style: {
					version: 8,
					sources: {
						streets: {
							type: 'geojson',
							data: {
								type: 'FeatureCollection',
								features: file.streets.map((street) => ({
									type: 'Feature',
									id: street.code,
									properties: {},
									geometry: { type: 'MultiLineString', coordinates: street.lines }
								}))
							}
						}
					},
					layers: [
						{ id: 'background', type: 'background', paint: { 'background-color': '#f4f4f2' } },
						{
							id: 'streets',
							type: 'line',
							source: 'streets',
							layout: { 'line-cap': 'round', 'line-join': 'round' },
							paint: {
								'line-width': ['interpolate', ['linear'], ['zoom'], 11, 1.5, 16, 5],
								'line-color': [
									'case',
									['boolean', ['feature-state', 'named'], false],
									'#e8590c',
									'#a3a3a0'
								]
							}
						}
					]
				}
			});
			created.touchZoomRotate.disableRotation();
			created.once('load', () => (map = created));
		});
		return () => {
			removed = true;
			created?.remove();
		};
	};

	$effect(() => {
		if (!map) return;
		for (const code of named) map.setFeatureState({ source: 'streets', id: code }, { named: true });
	});
</script>

<div class="map" {@attach mount}></div>

<style>
	.map {
		flex: 1;
		min-block-size: 0;
	}
</style>
