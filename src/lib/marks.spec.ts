import { readFileSync } from 'node:fs';
import type { Map as MapLibre } from 'maplibre-gl';
import { expect, test, vi } from 'vitest';
import { addMarkImages, drawings, point } from './marks';
import { type Landmark, marks } from './places';
import { mapTokens } from './tokens';

const declared = new Map(
	[
		...readFileSync(new URL('tokens.css', import.meta.url), 'utf8').matchAll(
			/(--[\w-]+):\s*([^;]+);/gu
		)
	].map(([, name, value]) => [name, value])
);
const tokens = mapTokens({ getPropertyValue: (name: string) => declared.get(name) ?? '' });
const landmarks: Landmark[] = JSON.parse(readFileSync('static/landmarks.json', 'utf8'));

const drawnImages = (canDraw = true) => {
	vi.stubGlobal('Path2D', function path(this: { path: string }, drawing: string) {
		this.path = drawing;
	});
	vi.stubGlobal(
		'OffscreenCanvas',
		class {
			getContext() {
				if (!canDraw) return null;
				const icon = { paper: '', ink: '', path: '' };
				return {
					fillStyle: '',
					strokeStyle: '',
					scale: () => {},
					beginPath: () => {},
					arc: () => {},
					fill() {
						icon.paper = this.fillStyle;
					},
					stroke(drawing: { path: string }) {
						icon.ink = this.strokeStyle;
						icon.path = drawing.path;
					},
					getImageData: () => icon
				};
			}
		}
	);
	const images = new Map<string, unknown>();
	const target: Pick<MapLibre, 'addImage'> = {
		addImage(name, image) {
			images.set(name, image);
			return target as MapLibre;
		}
	};
	addMarkImages(target as MapLibre, tokens);
	return images;
};

test('every landmark has its own drawing, in ink once known and in pencil before', () => {
	const images = drawnImages();
	const paths = new Map<string, string>([['point', point], ...Object.entries(drawings)]);
	const wanted = new Set(
		marks(landmarks, new Set(), false).map(({ properties }) => properties.drawing)
	);
	expect(Object.keys(drawings).filter((drawing) => !wanted.has(drawing))).toEqual([
		'ben-gurion-headstand'
	]);
	for (const drawing of paths.keys()) {
		const path = paths.get(drawing);
		expect(images.get(`mark-${drawing}-ink`)).toEqual({
			paper: tokens.paper,
			ink: tokens.named,
			path
		});
		expect(images.get(`mark-${drawing}-pencil`)).toEqual({
			paper: tokens.paper,
			ink: tokens.unnamed,
			path
		});
	}
});

test('a browser that cannot draw the marks still keeps labels off the streets', () => {
	expect([...drawnImages(false).keys()]).toEqual(['keep-clear']);
});
