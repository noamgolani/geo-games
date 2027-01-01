const page: typeof globalThis & { workerCase?: string } = globalThis;

export const workerCase = page.workerCase ?? 'A';

export const libraryAtNames = workerCase !== 'A';

export const heldBack = async <T>(ready: Promise<T>) => {
	const found = await ready;
	if (workerCase === 'C')
		await new Promise((resolve) => {
			setTimeout(resolve, 1500);
		});
	return found;
};
