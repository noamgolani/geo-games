export const keyboardWatch = () => {
	let width = 0;
	let tallest = 0;
	return (viewport: Pick<VisualViewport, 'width' | 'height'>) => {
		if (viewport.width !== width) tallest = 0;
		width = viewport.width;
		tallest = Math.max(tallest, viewport.height);
		return viewport.height < tallest * 0.75;
	};
};
