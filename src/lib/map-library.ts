import './map-library.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';

export { workerUrl };

const load = async () => {
	const library = await import('./map-parts.ts');
	library.setWorkerUrl(workerUrl);
	return library;
};

export const startMapLibrary = () => {
	load().catch(() => {});
};

export const mapLibrary = async (container: HTMLElement) => {
	try {
		return await load();
	} catch (error) {
		container.dataset.failed = '';
		throw error;
	}
};
