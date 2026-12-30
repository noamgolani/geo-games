export const firstUse = <Loaded>(load: () => Promise<Loaded>, failed: () => void) => {
	let ready: Loaded | undefined = $state.raw();
	let loading: Promise<Loaded | undefined> | undefined;

	const attempt = async () => {
		try {
			ready = await load();
		} catch {
			loading = undefined;
			failed();
		}
		return ready;
	};

	return {
		get ready() {
			return ready;
		},
		use: () => (loading ??= attempt())
	};
};
