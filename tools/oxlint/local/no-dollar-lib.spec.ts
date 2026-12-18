import { describe, expect, it } from 'vitest';
import { RuleTester } from 'oxlint/plugins-dev';
import rule from './no-dollar-lib.ts';

RuleTester.describe = describe;
RuleTester.it = (text, run) => it(text, () => expect(run).not.toThrow());

new RuleTester().run('no-dollar-lib', rule, {
	valid: ["import { guess } from '#lib/engine.ts';", "import x from '$library';"],
	invalid: [
		{
			code: "import { guess } from '$lib/engine.ts';",
			errors: [{ message: "Import from '#lib/…', not '$lib'." }]
		},
		{ code: "import lib from '$lib';", errors: 1 }
	]
});
