import type { GeoJSONSource, Map } from 'maplibre-gl';
import { lines } from '../src/lib/here.svelte.ts';
import { he } from '../src/lib/strings.ts';
import { pictures, publish, settled, until, type Phone, type Picture } from './phone.ts';
import { insideFaults, outsideFaults, type Location, type Point } from './verdict.ts';

export const dizengoff: Point = [34.7738, 32.08178];
const jerusalem: Point = [35.2276, 31.7767];

export const location = (): Location | null => {
	const element = document.querySelector<HTMLElement & { map: Map }>('.map');
	const button = document.querySelector('button.here');
	const message = document.querySelector<HTMLElement>('.strip p');
	if (!element || !button || !message) return null;
	const { map } = element;
	const data: { coordinates: Point[] } | undefined = map
		.getSource<GeoJSONSource>('here')
		?.serialize().data;
	const frame = element.getBoundingClientRect();
	const { lng, lat } = map.getCenter();
	return {
		secure: isSecureContext,
		on: button.getAttribute('aria-pressed') === 'true',
		message: message.innerText.trim(),
		dots: (data?.coordinates ?? []).map((at) => {
			const { x, y } = map.project(at);
			return {
				at,
				x: Math.round(x + frame.left),
				y: Math.round(y + frame.top - (visualViewport?.offsetTop ?? 0))
			};
		}),
		drawn: map.getLayer('here') ? map.queryRenderedFeatures({ layers: ['here'] }).length : 0,
		view: [Number(lng.toFixed(5)), Number(lat.toFixed(5)), Number(map.getZoom().toFixed(2))],
		width: innerWidth
	};
};

export const leaveTextBox = () => document.querySelector<HTMLElement>('#guess')?.blur();

const tapAndAnswer = async (
	phone: Phone,
	picture: Picture,
	asked: string[],
	messages: string[]
) => {
	await phone.tapButton(he.here);
	await until(`the location answers with one of: ${messages.join(', ')}`, async () => {
		const now = await phone.run(location);
		if (now && messages.includes(now.message)) return true;
		const question = await phone.locationQuestion();
		if (question) {
			asked.push(question.text);
			await picture(`question-${asked.length}`);
			await question.allow();
		}
		return false;
	});
	const after = await settled(phone);
	const shown = await until('the location is measured', () => phone.run(location));
	return { after, shown };
};

export const locate = async (phone: Phone) => {
	const picture = pictures(phone, 'location');
	const asked: string[] = [];
	const answer = (messages: string[]) => tapAndAnswer(phone, picture, asked, messages);
	try {
		await phone.run(leaveTextBox);
		await until('the keyboard closes', async () => !(await phone.keyboardShown()));
		const before = await settled(phone);
		const inside = await answer([lines.found.he, lines.outside.he, lines.lost.he]);
		await picture('inside');
		await phone.tapButton(he.here);
		await until('the location turns off', async () => {
			const now = await phone.run(location);
			return now && !now.on && now.dots.length === 0;
		});
		phone.placeAt(jerusalem);
		const outside = await answer([lines.outside.he, lines.lost.he]);
		await picture('outside');
		return publish(phone, 'location', {
			about: phone.about,
			asked,
			faults: [
				...(asked.length === 0 ? ['the phone never asked for permission'] : []),
				...insideFaults(before, inside.after, inside.shown, {
					at: dizengoff,
					message: lines.found.he
				}),
				...outsideFaults(before, outside.after, inside.shown, outside.shown, lines.outside.he)
			],
			before,
			inside,
			outside
		});
	} catch (error) {
		console.log('Permission questions answered:', asked);
		await picture('failed').catch(console.error);
		throw error;
	}
};
