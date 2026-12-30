import { milliseconds } from './tokens.ts';

export const heightWhileTyping = () => {
	let width = 0;
	let tallest = 0;
	return (viewport: Pick<VisualViewport, 'width' | 'height' | 'scale'>) => {
		const unzoomed = Math.round(viewport.width * viewport.scale);
		const height = Math.round(viewport.height * viewport.scale);
		if (unzoomed !== width) tallest = 0;
		width = unzoomed;
		tallest = Math.max(tallest, height);
		return height < tallest * 0.75 ? height : 0;
	};
};

export const watchKeyboard = (tell: (height: number, top: number) => void) => {
	const viewport = visualViewport;
	if (!viewport) return;
	const heightNow = heightWhileTyping();
	let top = 0;
	const measure = () => {
		if (viewport.scale < 1.01) top = viewport.pageTop;
		tell(heightNow(viewport), top);
	};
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
