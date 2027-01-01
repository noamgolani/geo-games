import './map-library.css';
import { inTime } from './places';
import { waitsForWorkerFile } from './worker-case';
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

const workerFile = Promise.withResolvers<void>();

export const workerFileEnds = (link: EventTarget) => {
	for (const end of ['load', 'error']) link.addEventListener(end, () => workerFile.resolve());
};

export const withWorker = async <Library>(library: Promise<Library>) => {
	if (waitsForWorkerFile) await inTime(workerFile.promise, library);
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
