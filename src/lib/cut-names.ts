import type { Map, PointLike } from 'maplibre-gl';

export const hideCutNames = (target: Map) => {
	let hidden = '';
	target.on('idle', () => {
		const { clientWidth: right, clientHeight: bottom } = target.getContainer();
		const edges: [PointLike, PointLike][] = [
			[
				[0, 0],
				[right, 0]
			],
			[
				[0, 0],
				[0, bottom]
			],
			[
				[right, 0],
				[right, bottom]
			],
			[
				[0, bottom],
				[right, bottom]
			]
		];
		const cut = edges
			.flatMap((edge) =>
				target
					.queryRenderedFeatures(edge, { layers: ['mark-labels'] })
					.map(({ properties }) => properties['label'])
			)
			.join();
		if (cut === hidden) return;
		hidden = cut;
		target.setPaintProperty('mark-labels', 'text-opacity', [
			'case',
			['in', ['get', 'label'], cut],
			0,
			1
		]);
	});
};
