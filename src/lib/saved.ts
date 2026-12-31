export const readSaved = (key: string) => {
	try {
		return localStorage.getItem(key);
	} catch {
		return null;
	}
};
