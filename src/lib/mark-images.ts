import type { Map } from 'maplibre-gl';
import { drawings, point } from './marks';
import type { MapTokens } from './tokens';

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
