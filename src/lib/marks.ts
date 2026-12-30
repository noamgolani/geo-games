import type {
	ExpressionSpecification,
	LayerSpecification,
	Map,
	SymbolLayerSpecification
} from 'maplibre-gl';
import type { MapTokens } from './tokens';

export const point =
	'M12 6A6 6 0 1 0 12 18A6 6 0 1 0 12 6M12 10.5A1.5 1.5 0 1 0 12 13.5A1.5 1.5 0 1 0 12 10.5';

export const drawings = {
	'central-bus-station':
		'M3 15V8.5Q3 7 4.5 7H18.5Q21 7 21 10V15ZM3 11H21M6.5 7V11M10 7V11M13.5 7V11M17 7V11M7 15.5A1.7 1.7 0 1 0 7 18.9A1.7 1.7 0 1 0 7 15.5M17 15.5A1.7 1.7 0 1 0 17 18.9A1.7 1.7 0 1 0 17 15.5',
	'ben-gurion-headstand':
		'M12 21A2 2 0 1 0 12 17A2 2 0 1 0 12 21M12 17V9M12 15L8.5 20.5M12 15L15.5 20.5M12 9L8.5 3M12 9L15.5 3M10 10.5H14',
	'jaffa-clock-tower':
		'M8.5 21V9H15.5V21M7 21H17M8.5 9L12 4L15.5 9M12 10.5A2.2 2.2 0 1 0 12 14.9A2.2 2.2 0 1 0 12 10.5M12 11.6V12.7L12.8 13.2M10.5 21V18H13.5V21',
	'hanging-orange-tree':
		'M12 2.5V6.5M6.5 2.5L9.8 7.6M17.5 2.5L14.2 7.6M12 6.5A3.2 3.2 0 1 0 12 12.9A3.2 3.2 0 1 0 12 6.5M12 12.9V14.5M8.5 14.5H15.5Q15.5 20.5 12 20.5Q8.5 20.5 8.5 14.5Z',
	'uri-geller-spoon':
		'M8 3.5A3 4 0 1 0 8 11.5A3 4 0 1 0 8 3.5M8.6 11.4L12 18.5Q12.8 20 14.5 19.6L20 18',
	'shalom-tower': 'M9 21V3H15V21M7 21H17M9 6H15M9 9H15M9 12H15M9 15H15M9 18H15',
	'azrieli-towers':
		'M6 9.5A3 3 0 1 0 6 15.5A3 3 0 1 0 6 9.5M12 9.5L15.2 15.5H8.8ZM17.5 9.5H21.5V15.5H17.5Z',
	'luna-park':
		'M12 4A6.5 6.5 0 1 0 12 17A6.5 6.5 0 1 0 12 4M12 4V17M5.5 10.5H18.5M7.4 5.9L16.6 15.1M16.6 5.9L7.4 15.1M12 10.5L8 21M12 10.5L16 21M6.5 21H17.5',
	'hatikva-market':
		'M3 9L5 4H19L21 9M3 9Q4.5 11 6 9Q7.5 11 9 9Q10.5 11 12 9Q13.5 11 15 9Q16.5 11 18 9Q19.5 11 21 9M5 10V20M19 10V20M5 15H19',
	bloomfield:
		'M12 5C18 5 21.5 8 21.5 12S18 19 12 19S2.5 16 2.5 12S6 5 12 5ZM12 8C15.8 8 17.8 9.8 17.8 12S15.8 16 12 16S6.2 14.2 6.2 12S8.2 8 12 8ZM12 8V16',
	'tel-aviv-university':
		'M12 5L21.5 9.5L12 14L2.5 9.5ZM6.5 11.5V16Q12 19.5 17.5 16V11.5M21.5 9.5V15M21.5 15L20.5 17.5H22.5Z'
} satisfies Record<string, string>;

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

export const addMarkImages = (target: Map, tokens: MapTokens) => {
	for (const [name, drawing] of [['point', point], ...Object.entries(drawings)])
		for (const [tone, ink] of [
			['ink', tokens.named],
			['pencil', tokens.unnamed]
		]) {
			const icon = markIcon(drawing, ink, tokens.paper);
			if (icon) target.addImage(`mark-${name}-${tone}`, icon, { pixelRatio: 2 });
		}
	target.addImage('keep-clear', { width: 6, height: 6, data: new Uint8Array(6 * 6 * 4) });
};

export const labelFont = 'Frank Ruhl Libre';

const markOrder: ExpressionSpecification = ['case', ['get', 'first'], 0, 1];

export const markLayers = (): LayerSpecification[] => [
	{
		id: 'marks',
		type: 'symbol',
		source: 'marks',
		filter: ['has', 'drawing'],
		layout: {
			'icon-image': [
				'concat',
				'mark-',
				['get', 'drawing'],
				['case', ['get', 'known'], '-ink', '-pencil']
			],
			'icon-size': ['interpolate', ['linear'], ['zoom'], 11, 0.6, 14, 0.9, 16, 1.1],
			'symbol-sort-key': markOrder
		}
	}
];

export const markLabelLayer = (tokens: MapTokens): LayerSpecification => ({
	id: 'mark-labels',
	type: 'symbol',
	source: 'marks',
	minzoom: 13,
	layout: {
		'symbol-sort-key': markOrder,
		'text-field': [
			'step',
			['zoom'],
			['case', ['get', 'crowded'], '', ['get', 'label']],
			14,
			['get', 'label']
		],
		'text-font': [labelFont],
		'text-size': 13,
		'text-padding': 0,
		'text-variable-anchor': ['top', 'bottom', 'right', 'left'],
		'text-radial-offset': 1.5
	},
	paint: {
		'text-color': ['case', ['get', 'known'], tokens.named, tokens.inkMuted],
		'text-halo-color': tokens.halo,
		'text-halo-width': 2
	}
});

export const stampLayer = (tokens: MapTokens): SymbolLayerSpecification => ({
	id: 'stamps',
	type: 'symbol',
	source: 'stamps',
	layout: {
		'symbol-sort-key': ['-', ['get', 'total']],
		'text-field': [
			'step',
			['zoom'],
			['case', ['get', 'crowded'], '', ['get', 'name']],
			12,
			['get', 'name']
		],
		'text-font': [labelFont],
		'text-size': ['interpolate', ['linear'], ['zoom'], 11, 11, 15, 19],
		'text-max-width': 8,
		'text-variable-anchor': ['center', 'top', 'bottom'],
		'text-radial-offset': 0.5
	},
	paint: {
		'text-color': tokens.named,
		'text-halo-color': tokens.awake,
		'text-halo-width': ['interpolate', ['linear'], ['zoom'], 11, 2.5, 15, 4.5]
	}
});

export const keepClearLayer: LayerSpecification = {
	id: 'keep-clear',
	type: 'symbol',
	source: 'named',
	minzoom: 13,
	layout: {
		'symbol-placement': 'line',
		'symbol-spacing': 10,
		'icon-image': 'keep-clear',
		'icon-overlap': 'always'
	},
	paint: { 'icon-opacity': 0 }
};
