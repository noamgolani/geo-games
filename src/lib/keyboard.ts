import { milliseconds } from './tokens.ts';

export const heightWhileTyping = () => {
	let width = 0;
	let tallest = 0;
	return (viewport: Pick<VisualViewport, 'width' | 'height'>) => {
		if (viewport.width !== width) tallest = 0;
		width = viewport.width;
		tallest = Math.max(tallest, viewport.height);
		return viewport.height < tallest * 0.75 ? viewport.height : 0;
	};
};

export const watchKeyboard = (tell: (height: number, top: number) => void) => {
	const viewport = visualViewport;
	if (!viewport) return;
	const heightNow = heightWhileTyping();
	const measure = () => tell(heightNow(viewport), viewport.pageTop);
	measure();
	const stop = new AbortController();
	for (const event of ['resize', 'scroll'])
		viewport.addEventListener(event, measure, { signal: stop.signal });
	return () => stop.abort();
};

export const shake = (box: HTMLElement | undefined, done: () => void) => {
	if (!box) return;
	const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
	const tokens = getComputedStyle(box);
	const motion = box.animate(still ? [] : { translate: ['0', '6px', '-6px', '6px', '0'] }, {
		duration: milliseconds(tokens.getPropertyValue('--duration-shake')),
		easing: tokens.getPropertyValue('--ease-shake')
	});
	motion.onfinish = done;
};
