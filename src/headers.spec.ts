import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

test('static/_headers sends the frame policy, and keeps geolocation to our own origin, on every path', () => {
	const [everywhere = ''] = readFileSync('static/_headers', 'utf8').split('\n\n');
	const [path, ...lines] = everywhere.split('\n');
	expect(path).toBe('/*');
	expect(lines.map((line) => /^ {2}([\w-]+): (.+)$/u.exec(line)?.slice(1))).toEqual([
		['Content-Security-Policy', "frame-ancestors 'none'"],
		['X-Frame-Options', 'DENY'],
		['Permissions-Policy', 'geolocation=(self)']
	]);
});
