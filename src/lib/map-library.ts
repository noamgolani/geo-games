import './map-library.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';

export { workerUrl };

const load = async () => {
	const { Map, setWorkerUrl } = await import('maplibre-gl');
	setWorkerUrl(workerUrl);
	return Map;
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
