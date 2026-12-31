const ipv4 = /^(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(?:\.(?!$)|$)){4}$/u;

const groupsOf = (part: string) => (part === '' ? [] : part.split(':'));

export const networkOf = (address: string): string | undefined => {
	if (ipv4.test(address)) return address;
	const written = `http://[${address}]/`;
	if (!/^[\da-f:.]+$/iu.test(address) || !URL.canParse(written)) return;
	const [head = '', tail] = new URL(written).hostname.slice(1, -1).split('::');
	const first = groupsOf(head);
	const last = groupsOf(tail ?? '');
	const zeros = Array.from({ length: 8 - first.length - last.length }, () => '0');
	return [...first, ...zeros, ...last].slice(0, 3).join(':');
};
