import { readFileSync } from 'node:fs';
import * as devalue from 'devalue';
import { expect, test } from 'vitest';
import { devalueLeft } from './devalue-left.ts';

test('the names the build looks for are the ones devalue has, for writing and for reading', () => {
	expect(() => devalue.stringify(() => {})).toThrow(
		expect.objectContaining({ name: expect.toSatisfy(devalueLeft) })
	);
	expect(() => devalue.parse('[["ArrayBuffer",1]]')).toThrow(
		expect.objectContaining({ message: expect.toSatisfy(devalueLeft) })
	);
});

test('the module in place of devalue has none of them', () => {
	expect(devalueLeft(readFileSync('src/history-state.ts', 'utf8'))).toBe(false);
});
