import type { Map } from 'maplibre-gl';
import type { Path } from './fingers.ts';
import { leaveTextBox } from './location.ts';
import { pictures, publish, settled, until, type Phone } from './phone.ts';
import { touchFaults, type Touched } from './verdict.ts';

type Seen = {
	start: ReturnType<Map['getCenter']>;
	lowest: number;
	highest: number;
	scale: number;
	scrolled: number;
};

declare global {
	var touchSeen: Seen | undefined;
}

const watchMap = () => {
	const map = document.querySelector<HTMLElement & { map: Map }>('.map')?.map;
	if (!map) return;
	const start = map.getCenter();
	if (globalThis.touchSeen) {
		globalThis.touchSeen.start = start;
		return;
	}
	const zoom = map.getZoom();
	const seen: Seen = { start, lowest: zoom, highest: zoom, scale: 1, scrolled: 0 };
	globalThis.touchSeen = seen;
	const look = () => {
		const { scale = 1, offsetLeft = 0, offsetTop = 0 } = visualViewport ?? {};
		seen.lowest = Math.min(seen.lowest, map.getZoom());
		seen.highest = Math.max(seen.highest, map.getZoom());
		if (Math.abs(scale - 1) > Math.abs(seen.scale - 1)) seen.scale = scale;
		const away = [scrollX, scrollY, offsetLeft, offsetTop].map((one) => Math.abs(one));
		seen.scrolled = Math.max(seen.scrolled, ...away);
	};
	map.on('zoom', look);
	addEventListener('scroll', look);
	visualViewport?.addEventListener('scroll', look);
	visualViewport?.addEventListener('resize', look);
	look();
};

const touched = (): Touched | null => {
	const map = document.querySelector<HTMLElement & { map: Map }>('.map')?.map;
	const seen = globalThis.touchSeen;
	if (!map || !seen) return null;
	const [was, now] = [map.project(seen.start), map.project(map.getCenter())];
	return {
		zoom: map.getZoom(),
		limits: [map.getMinZoom(), map.getMaxZoom()],
		moved: [Math.round(was.x - now.x), Math.round(was.y - now.y)],
		reached: [seen.lowest, seen.highest],
		pageZoom: seen.scale,
		scrolled: seen.scrolled
	};
};

const place = () => {
	const frame = document.querySelector('.map')?.getBoundingClientRect();
	if (!frame) return null;
	const x = Math.round(frame.left + frame.width / 2);
	const y = Math.round(frame.top + frame.height * 0.35);
	const actions = [-100, 0, 100].map((away) => {
		const element = document.elementFromPoint(x + away, y);
		if (!element?.closest('.map')) return 'not the map';
		return getComputedStyle(element).touchAction;
	});
	return { x, y, action: [...new Set(actions)].join(', ') };
};

export const pinchAndDrag = async (phone: Phone) => {
	const started = Date.now();
	const picture = pictures(phone, 'touch');
	try {
		await phone.open();
		await phone.run(leaveTextBox);
		await until('the keyboard closes', async () => !(await phone.keyboardShown()));
		await settled(phone);
		const { x, y, action } = await until('the map is measured', () => phone.run(place));
		const touch = async (paths: Path[]) => {
			await phone.run(watchMap);
			await phone.fingers(paths);
			await settled(phone);
			const now = await phone.run(touched);
			if (!now) throw new Error('A touch on the map opened the page again');
			console.log('touch', JSON.stringify(now));
			return now;
		};
		const pinch = (from: number, to: number) =>
			touch([-1, 1].map((side) => ({ from: [x + side * from, y], to: [x + side * to, y] })));
		const spread = await pinch(20, 100);
		const dragged = await touch([{ from: [x - 30, y - 40], to: [x + 30, y + 40] }]);
		await picture('dragged');
		const pinched = await pinch(100, 20);
		const smallest = await pinch(100, 20);
		await picture('smallest');
		await pinch(20, 100);
		await pinch(20, 100);
		const largest = await pinch(20, 100);
		await picture('largest');
		const steps = { spread, dragged, pinched, smallest, largest };
		const found = publish(phone, 'touch', {
			about: phone.about,
			faults: touchFaults(action, steps),
			seconds: Math.round((Date.now() - started) / 1000),
			action,
			...steps
		});
		if (found.length > 0) throw new Error(found.join('; '));
	} catch (error) {
		await picture('failed').catch(console.error);
		throw error;
	}
};
