export type Moment = 'before' | 'after' | 'library arrives' | 'map is built' | 'first frame';

export const typeInPage = (wanted: Moment) => {
	const sendIf = (moment: Moment, at: number) => {
		if (moment !== wanted) return;
		performance.mark('enter sent', { startTime: at });
		performance.mark('enter handled');
		const box = document.querySelector<HTMLInputElement>('#guess');
		if (!box) return;
		box.value = 'דיזנגוף';
		box.dispatchEvent(new Event('input', { bubbles: true }));
		box.form?.requestSubmit();
	};
	const usable = new MutationObserver(() => {
		const mode = document.querySelector<HTMLInputElement>('input[type=checkbox]');
		if (mode?.disabled !== false) return;
		usable.disconnect();
		sendIf('before', performance.now());
	});
	usable.observe(document, { subtree: true, childList: true, attributes: true });
	const unpacked = new MutationObserver(() => {
		if (!document.querySelector('.map')) return;
		unpacked.disconnect();
		performance.mark('shapes unpacked');
		setTimeout(sendIf, 20, 'after', performance.now() + 20);
	});
	unpacked.observe(document, { subtree: true, childList: true });
	addEventListener(wanted, () => {
		const at = performance.getEntriesByName(wanted)[0]?.startTime ?? 0;
		void scheduler.postTask(() => sendIf(wanted, at), { priority: 'user-blocking' });
	});
};

export const watchLibrary = () => {
	const reached = new Set<Moment>();
	const reach = (moment: Moment, at = performance.now()) => {
		if (reached.has(moment)) return;
		reached.add(moment);
		performance.mark(moment, { startTime: at });
		dispatchEvent(new Event(moment));
	};
	new PerformanceObserver((list) => {
		for (const file of list.getEntries())
			if (
				file instanceof PerformanceResourceTiming &&
				file.name.endsWith('.js') &&
				file.decodedBodySize > 500_000
			)
				reach('library arrives', file.responseEnd);
	}).observe({ type: 'resource' });
	const { getContext } = HTMLCanvasElement.prototype;
	Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
		configurable: true,
		writable: true,
		value(this: HTMLCanvasElement, ...wish: Parameters<typeof getContext>) {
			if (this.closest('.map')) reach('map is built');
			return getContext.call(this, ...wish);
		}
	});
	const mark = performance.mark.bind(performance);
	performance.mark = (name, options) => {
		if (name === 'map frame') reach('first frame');
		return mark(name, options);
	};
};
