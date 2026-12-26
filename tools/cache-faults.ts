const longCache = 'public, max-age=31536000, immutable';

const hashedName = /(?:\/chunks\/|[.-])[\w-]{8}\.\w+$/u;

const cacheRules = (headers: string) =>
	headers.split(/\n(?=\/)/u).flatMap((rule) => {
		const [path = '', ...lines] = rule.split('\n');
		return lines.flatMap((line) => {
			const value = /^\s+cache-control:\s*(.+)$/iu.exec(line)?.[1];
			return value ? [{ path, value }] : [];
		});
	});

const covers = (path: string, file: string) =>
	path.endsWith('*') ? file.startsWith(path.slice(0, -1)) : file === path;

export const cacheFaults = (headers: string, files: string[]) => {
	const rules = cacheRules(headers);
	return files.filter((file) => {
		const sent = rules.filter(({ path }) => covers(path, file)).map(({ value }) => value);
		return sent.join(', ') !== (hashedName.test(file) ? longCache : '');
	});
};
