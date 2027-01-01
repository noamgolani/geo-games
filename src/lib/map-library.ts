import './map-library.css';
import { inTime } from './places';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';

export { workerUrl };

const load = async () => {
	const { Map, setWorkerUrl } = await import('maplibre-gl');
	setWorkerUrl(workerUrl);
	return Map;
};

export const answeredSlowly = () => {
	const visits: Partial<PerformanceNavigationTiming>[] = performance.getEntriesByType('navigation');
	return visits.some(
		({ requestStart = 0, responseStart = 0 }) => responseStart - requestStart > 400
	);
};

export const startMapLibrary = (whenSlow = false) => {
	if (!whenSlow || answeredSlowly()) load().catch(() => {});
};

const workerFile = Promise.withResolvers<void>();

export const workerFileEnded = () => workerFile.resolve();

export const withWorker = async <Library>(library: Promise<Library>) => {
	const tag = document.querySelector<HTMLLinkElement>(`link[href="${workerUrl}"]`);
	if (tag?.relList.supports('preload')) await inTime(workerFile.promise, library);
	return library;
};

export const mapLibrary = async (container: HTMLElement) => {
	try {
		return await load();
	} catch (error) {
		container.dataset.failed = '';
		throw error;
	}
};
