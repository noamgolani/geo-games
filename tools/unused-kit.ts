const linkPreloading = `	if (!navigator.connection?.saveData) {
		setup_preload();
	}
`;

const snapshotCapture = 'if (props.components.some((c) => c?.snapshot)) {';

const snapshotRestore = `	snapshots[index]?.forEach((value, i) => {
		props.components[i]?.snapshot?.restore(value);
	});
`;

const without = (code: string, unused: string, instead = '') => {
	const [before = '', after, ...more] = code.split(unused);
	if (after === undefined || more.length > 0)
		throw new Error(`SvelteKit changed: not found exactly once in its client.js:\n${unused}`);
	return before + instead + after;
};

export const withoutLinkPreloading = (code: string) => without(code, linkPreloading);

export const withoutUnused = (code: string) =>
	without(without(withoutLinkPreloading(code), snapshotCapture, 'if (false) {'), snapshotRestore);
