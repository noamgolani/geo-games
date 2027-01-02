export type TraceEvent = {
	name: string;
	ph: string;
	ts: number;
	dur?: number;
	pid: number;
	tid: number;
	args?: { name?: string; fileName?: string; data?: { url?: string; startTime?: number } };
};

export const scripts = new Set([
	'EvaluateScript',
	'v8.evaluateModule',
	'v8.compile',
	'v8.compileModule',
	'FunctionCall',
	'EventDispatch',
	'TimerFire',
	'FireAnimationFrame',
	'FireIdleCallback',
	'RunMicrotasks',
	'MinorGC',
	'MajorGC'
]);

export const gpuWait = /^(?:GLES2|ImplementationBase|CommandBuffer|GpuChannelHost)/u;

export const scriptTimeMs = (events: TraceEvent[], from: string, to: string) => {
	const start = events.find((event) => event.name === from)?.ts ?? Infinity;
	const end = events.find((event) => event.name === to)?.ts ?? -Infinity;
	const mainThreads = new Set(
		events.flatMap((event) =>
			event.name === 'thread_name' && event.args?.name === 'CrRendererMain'
				? [`${event.pid}:${event.tid}`]
				: []
		)
	);
	const totals = new Map<string, number>();
	const scriptEnds = new Map<string, number>();
	const waitEnds = new Map<string, number>();
	const timed = events.filter(
		(event) => event.ph === 'X' && mainThreads.has(`${event.pid}:${event.tid}`)
	);
	for (const event of timed.toSorted((a, b) => a.ts - b.ts || (b.dur ?? 0) - (a.dur ?? 0))) {
		const thread = `${event.pid}:${event.tid}`;
		const finish = event.ts + (event.dur ?? 0);
		const inWindow = Math.max(0, Math.min(end, finish) - Math.max(start, event.ts));
		const inScript = event.ts < (scriptEnds.get(thread) ?? -Infinity);
		if (!inScript && scripts.has(event.name)) {
			scriptEnds.set(thread, finish);
			totals.set(thread, (totals.get(thread) ?? 0) + inWindow);
		} else if (
			inScript &&
			gpuWait.test(event.name) &&
			event.ts >= (waitEnds.get(thread) ?? -Infinity)
		) {
			waitEnds.set(thread, finish);
			totals.set(thread, (totals.get(thread) ?? 0) - inWindow);
		}
	}
	return Math.max(0, ...totals.values()) / 1000;
};
