import { expect, it } from 'vitest';
import { scriptTimeMs, type TraceEvent } from './script-time.ts';

const page = 1;
const other = 2;
const main = 10;
const worker = 11;

const thread = (pid: number, tid: number, name: string): TraceEvent => ({
	name: 'thread_name',
	ph: 'M',
	ts: 0,
	pid,
	tid,
	args: { name }
});

const task = (name: string, ts: number, dur: number, tid = main, pid = page): TraceEvent => ({
	name,
	ph: 'X',
	ts,
	dur,
	pid,
	tid
});

const mark = (name: string, ts: number): TraceEvent => ({
	name,
	ph: 'R',
	ts,
	pid: page,
	tid: main
});

const window = [mark('interaction', 1000), mark('map drawn', 9000)];
const threads = [
	thread(page, main, 'CrRendererMain'),
	thread(page, worker, 'DedicatedWorker thread'),
	thread(other, main, 'CrRendererMain')
];

it('adds the outermost script events of the page main thread inside the window', () => {
	const events = [
		...threads,
		...window,
		task('EventDispatch', 1000, 3000),
		task('FunctionCall', 1200, 2000),
		task('MinorGC', 4000, 1000)
	];
	expect(scriptTimeMs(events, 'interaction', 'map drawn')).toBe(4);
});

it('cuts script events at the edges of the window', () => {
	const events = [
		...threads,
		...window,
		task('TimerFire', 0, 2000),
		task('FireAnimationFrame', 8000, 3000)
	];
	expect(scriptTimeMs(events, 'interaction', 'map drawn')).toBe(2);
});

it('leaves out frame commits, waits for the GPU inside scripts, workers and other pages', () => {
	const events = [
		...threads,
		...window,
		task('Commit', 1000, 5000),
		task('FunctionCall', 6000, 2000),
		task('CommandBufferProxyImpl::WaitForGetOffsetInRange', 6500, 1000),
		task('GLES2::ReadPixels', 6600, 500),
		task('FunctionCall', 1000, 5000, worker),
		task('FunctionCall', 1000, 500, main, other)
	];
	expect(scriptTimeMs(events, 'interaction', 'map drawn')).toBe(1);
});

it('picks the page main thread that ran the most script', () => {
	const events = [
		...threads,
		...window,
		task('EvaluateScript', 1000, 1000),
		task('EvaluateScript', 1000, 3000, main, other)
	];
	expect(scriptTimeMs(events, 'interaction', 'map drawn')).toBe(3);
});
