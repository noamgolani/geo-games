import { until } from './phone.ts';

const nodesIn = (dump: string) =>
	[...dump.matchAll(/<node [^>]*>/gu)].map(([node]) => {
		const value = (name: string) => new RegExp(` ${name}="([^"]*)"`, 'u').exec(node)?.[1] ?? '';
		const [left = 0, top = 0, right = 0, bottom = 0] = (value('bounds').match(/\d+/gu) ?? []).map(
			Number
		);
		return {
			app: value('package'),
			id: value('resource-id').replace(/^.*\//u, ''),
			label: value('content-desc') || value('text'),
			bounds: value('bounds'),
			top,
			seen: right > left && bottom > top,
			tap: `input tap ${Math.round((left + right) / 2)} ${Math.round((top + bottom) / 2)}`
		};
	});

const holds = (dump: string) => {
	const windows = dump.match(/<window [^>]*>/gu) ?? [];
	const nodes = nodesIn(dump)
		.filter(({ id, label }) => id || label)
		.map(({ app, id, label, bounds }) => `${app} | ${id} | ${label} | ${bounds}`);
	return [`${dump.length} characters`, ...windows, ...nodes].join('\n');
};

export const tapsFor = (dump: string, name: string) => {
	const keys = nodesIn(dump)
		.filter(({ app, seen }) => seen && app === 'com.google.android.inputmethod.latin')
		.toSorted((one, two) => two.top - one.top);
	const letters = [...name].map((letter) =>
		keys.find(({ label }) => new RegExp(`^${letter}(?:,|$)`, 'iu').test(label))
	);
	const enter = keys.find(
		({ id, label }) => id === 'key_pos_ime_action' || /^(?:go|enter|done|search)$/iu.test(label)
	);
	const missing = [...name].filter((_, at) => !letters[at]);
	if (!enter) missing.push('Enter');
	if (!enter || missing.length > 0)
		throw new Error(
			`The screen dump does not list these Gboard keys: ${missing.join(' ')}. It holds:\n${holds(dump)}`
		);
	return { letters: letters.flatMap((key) => key?.tap ?? []), enter: enter.tap };
};

type Keyboard = { tap: (command: string) => Promise<string>; held: () => Promise<string | null> };

export const tapWord = async (
	{ tap, held }: Keyboard,
	name: string,
	letters: string[],
	seconds = 10
) => {
	const times: string[] = [];
	for (const [at, command] of letters.entries()) {
		const started = Date.now();
		const wanted = name.slice(0, at + 1);
		await tap(command);
		await until(
			`"${wanted}" in the text box`,
			async () => (await held()) === wanted,
			seconds
		).catch(async (error) => {
			throw new Error(
				`Gboard was tapped once on letter ${at + 1} of "${name}" (${command}), but the text box holds "${await held()}", not "${wanted}"`,
				{ cause: error }
			);
		});
		times.push(`${name[at]} ${Date.now() - started} ms`);
	}
	return times.join(', ');
};
