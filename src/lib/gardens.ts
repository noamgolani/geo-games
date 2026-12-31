import type { LayerSpecification, Map } from 'maplibre-gl';
import type { Beach } from './beaches';
import { labelFont } from './marks';
import type { PlaceFile } from './places';
import { beachLabels, type Sand, sandsIn } from './sand';
import { byZoom, ifState, type MapTokens } from './tokens';

type Garden = {
	code: number;
	he: string;
	bare: string;
	en: string;
	pieces: number[];
	at: [number, number];
};

export const gardens: Garden[] = [
	{
		code: 2825,
		he: 'פארק הירקון',
		bare: 'הירקון',
		en: 'Yarkon Park',
		pieces: [17, 40, 49, 51, 52, 56, 80, 81, 82, 93],
		at: [34.8126, 32.10225]
	},
	{
		code: 337,
		he: "גן צ'רלס קלור",
		bare: "צ'רלס קלור",
		en: 'Charles Clore Park',
		pieces: [117, 121, 122],
		at: [34.76098, 32.06431]
	},
	{
		code: 2826,
		he: 'פארק דרום',
		bare: 'דרום',
		en: 'South Park',
		pieces: [46],
		at: [34.80346, 32.04251]
	},
	{
		code: 159,
		he: 'פארק אדית וולפסון',
		bare: 'וולפסון',
		en: 'Edith Wolfson Park',
		pieces: [43],
		at: [34.80588, 32.05868]
	},
	{
		code: 2236,
		he: 'פארק ראול ולנברג',
		bare: 'ראול ולנברג',
		en: 'Raoul Wallenberg Park',
		pieces: [3, 11],
		at: [34.83954, 32.11502]
	},
	{
		code: 3148,
		he: 'גינת אור החיים',
		bare: 'אור החיים',
		en: 'Or HaHayim Garden',
		pieces: [112],
		at: [34.76533, 32.04599]
	},
	{
		code: 157,
		he: 'גן התקווה',
		bare: 'התקווה',
		en: 'HaTikva Garden',
		pieces: [75],
		at: [34.79509, 32.05218]
	},
	{
		code: 369,
		he: 'גן קרני וולבולסקי',
		bare: 'קרני וולבולסקי',
		en: 'Karni Volvolsky Garden',
		pieces: [72],
		at: [34.79509, 32.08089]
	},
	{
		code: 140,
		he: 'גן העצמאות',
		bare: 'העצמאות',
		en: 'Independence Garden',
		pieces: [105],
		at: [34.77182, 32.09127]
	},
	{
		code: 3549,
		he: 'פארק חופי רידינג',
		bare: 'חופי רידינג',
		en: 'Reading Shore Park',
		pieces: [100, 102],
		at: [34.77673, 32.10693]
	},
	{
		code: 113,
		he: 'פארק החורשות',
		bare: 'החורשות',
		en: 'HaHurshot Park',
		pieces: [106],
		at: [34.77063, 32.04584]
	},
	{
		code: 1854,
		he: 'גני יפו העתיקה',
		bare: 'יפו העתיקה',
		en: 'Old Jaffa Gardens',
		pieces: [128, 129],
		at: [34.7534, 32.05448]
	},
	{
		code: 94,
		he: 'גן דוידוף',
		bare: 'דוידוף',
		en: 'Davidoff Garden',
		pieces: [123],
		at: [34.75763, 32.03795]
	},
	{
		code: 400,
		he: 'גן סעדיה שושני',
		bare: 'סעדיה שושני',
		en: 'Saadia Shoshani Garden',
		pieces: [6],
		at: [34.836, 32.11552]
	},
	{
		code: 231,
		he: 'גן מאיר',
		bare: 'מאיר',
		en: 'Meir Garden',
		pieces: [104],
		at: [34.7733, 32.07306]
	}
];

export const withGardens = (beaches: Beach[]) => [...beaches, ...gardenNames];

const codes = new Set(gardens.map(({ code }) => code));

export const foundIn = (named: number[], places: Beach[]) => {
	const shore = named.filter((code) => !codes.has(code));
	const found = named.length - shore.length;
	const total = places.length - gardens.length;
	return {
		shore,
		total,
		gardens: found,
		line: (beach?: Beach): [number, number, boolean] =>
			beach?.garden ? [found, gardens.length, true] : [shore.length, total, false]
	};
};

const gardenNames: Beach[] = gardens.map(({ code, he, bare, en }) => ({
	code,
	he,
	en,
	other: [bare],
	shore: true,
	garden: true
}));

const lawnsIn = (parks: [number, number][][][]) =>
	gardens.map(({ code, pieces }) => ({
		type: 'Feature' as const,
		id: code,
		properties: { garden: true },
		geometry: {
			type: 'MultiPolygon' as const,
			coordinates: pieces.map((piece) => parks[piece]?.slice(0, 1) ?? [])
		}
	}));

type Place = Sand | ReturnType<typeof lawnsIn>[number];

export const placesIn = (places: PlaceFile | undefined, parks: [number, number][][][]): Place[] => [
	...sandsIn(places),
	...lawnsIn(parks)
];

const isSand = (place: Place): place is Sand => 'code' in place.properties;

export const placeLabels = (
	places: Place[],
	named: Set<number>,
	english: boolean,
	drawn: string[]
) => [
	...beachLabels(
		places.filter((place) => isSand(place)),
		named,
		english
	),
	...gardens
		.filter(({ code, he, en }) => named.has(code) && !drawn.includes(english ? en : he))
		.map(({ he, en, at, pieces }) => ({
			type: 'Feature' as const,
			properties: { garden: english ? en : he, large: pieces.length > 3 },
			geometry: { type: 'Point' as const, coordinates: at }
		}))
];

export const stampsDrawn = (map: Map) =>
	map.getLayer('stamps')
		? map
				.queryRenderedFeatures({ layers: ['stamps'] })
				.map(({ properties }) => String(properties['name']))
				.toSorted()
				.join('\n')
		: '';

const inkWidth = [
	[11, 0.7],
	[13, 1.5],
	[15, 2.6],
	[17, 4.2]
];

const edge = (id: string, tokens: MapTokens, inked: boolean): LayerSpecification => ({
	id,
	type: 'line',
	source: 'beach',
	filter: ['has', 'garden'],
	layout: { 'line-join': 'round' },
	paint: {
		'line-color': inked ? tokens.named : tokens.unnamed,
		'line-width': byZoom(inked ? inkWidth : tokens.beachUnnamedWidth),
		'line-opacity': inked ? ifState('named', 1, 0) : ifState('named', 0, 1)
	}
});

export const gardenLayers = (tokens: MapTokens) => [
	edge('garden-pencil', tokens, false),
	edge('garden-ink', tokens, true)
];

export const gardenLabelLayer = (tokens: MapTokens): LayerSpecification => ({
	id: 'garden-labels',
	type: 'symbol',
	source: 'marks',
	filter: ['has', 'garden'],
	layout: {
		'text-field': [
			'step',
			['zoom'],
			['case', ['get', 'large'], ['get', 'garden'], ''],
			13,
			['get', 'garden']
		],
		'text-font': [labelFont],
		'text-size': ['interpolate', ['linear'], ['zoom'], 11, 10, 13, 13, 15, 15],
		'text-padding': 0,
		'text-variable-anchor': ['center', 'top', 'bottom'],
		'text-radial-offset': 0.5
	},
	paint: {
		'text-color': tokens.named,
		'text-halo-color': tokens.halo,
		'text-halo-width': 3
	}
});
