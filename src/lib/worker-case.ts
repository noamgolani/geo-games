const page: typeof globalThis & { workerCase?: string } = globalThis;

const workerCase = page.workerCase ?? 'F';

export const waitsForWorkerFile = workerCase !== 'E';

export const libraryAtNames = workerCase === 'G' || workerCase === 'H';
