import './map-library.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';

export { workerUrl };

export const mapLibrary = async (container: HTMLElement) => {
	try {
		const { Map, setWorkerUrl } = await import('maplibre-gl');
		setWorkerUrl(workerUrl);
		return Map;
	} catch (error) {
		container.dataset.failed = '';
		throw error;
	}
};
