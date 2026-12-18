<script lang="ts">
	import 'maplibre-gl/dist/maplibre-gl.css';
	import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
	import type { ExpressionSpecification, Map, StyleSpecification } from 'maplibre-gl';
	import type { StreetFile } from './streets';

	let { file, named, ended }: { file: StreetFile; named: number[]; ended: boolean } = $props();

	let map: Map | undefined = $state.raw();
	let busy = $state(true);

	const lineWidth: ExpressionSpecification = ['interpolate', ['linear'], ['zoom'], 11, 1.5, 16, 5];
	const revealedWidth: ExpressionSpecification = [
		'interpolate',
		['linear'],
		['zoom'],
		11,
		1,
		16,
		3.5
	];

	const style = (): StyleSpecification => ({
		version: 8,
		sources: {
			streets: {
				type: 'geojson',
				data: {
					type: 'FeatureCollection',
					features: file.streets.map((street) => ({
						type: 'Feature',
						id: street.code,
						properties: street.unscored ? {} : { scored: true },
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
				paint: { 'line-width': lineWidth, 'line-color': '#a3a3a0' }
			},
			{
				id: 'revealed-streets',
				type: 'line',
				source: 'streets',
				filter: ['has', 'scored'],
				layout: { 'line-cap': 'butt', 'line-join': 'round', visibility: 'none' },
				paint: { 'line-width': revealedWidth, 'line-color': '#d64a36', 'line-dasharray': [3, 2] }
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
			}
		]
	});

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
			created = new Map({
				container,
				bounds,
				fitBoundsOptions: { padding: 24 },
				dragRotate: false,
				touchPitch: false,
				attributionControl: false,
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
		if (named.length < lit.size) {
			map.removeFeatureState({ source: 'streets' });
			lit.clear();
		}
		for (const code of named) {
			if (lit.has(code)) continue;
			lit.add(code);
			map.setFeatureState({ source: 'streets', id: code }, { named: true });
		}
	});

	$effect(() => {
		map?.setLayoutProperty('revealed-streets', 'visibility', ended ? 'visible' : 'none');
	});
</script>

<div class="map" aria-busy={busy} {@attach mount}></div>

<style>
	.map {
		flex: 1;
		min-block-size: 0;
	}
</style>
