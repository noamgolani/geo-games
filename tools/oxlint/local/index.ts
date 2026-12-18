import { definePlugin } from '@oxlint/plugins';
import noDollarLib from './no-dollar-lib.ts';

export default definePlugin({
	meta: { name: 'local' },
	rules: { 'no-dollar-lib': noDollarLib }
});
