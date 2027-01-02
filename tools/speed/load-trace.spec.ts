import { expect, test } from 'vitest';
import { loadTrace } from './load-trace.ts';

const event = (name: string, ts: number, dur: number, url?: string, tid = 1) => ({
	name,
	ph: 'X',
	ts: ts * 1000,
	dur: dur * 1000,
	pid: 1,
	tid,
	args: { data: { url } }
});

const mark = (name: string, at: number, waiting?: string[]) => ({ name, at, waiting });

const library = '/_app/chunks/map.js';
const worker = '/_app/workers/worker.js';
const file = { asked: 10, firstByte: 20, end: 30 };

const compile = [
	{ ...event('v8.compileModule', 1290, 0), ph: 'B', args: { fileName: `https://site${library}` } },
	{ ...event('v8.compileModule', 1294, 0), ph: 'E' }
];

test('the work between two marks is told with its script, also when it is short or outside a task', () => {
	const lines = loadTrace(
		[
			{ ...event('page start', 1000, 0), ph: 'I', args: { data: { startTime: 50 } } },
			event('RunTask', 1000, 90),
			event('RunTask', 1100, 100),
			event('FunctionCall', 1110, 60, `https://site${library}`),
			event('FunctionCall', 1120, 30, 'https://site/inner.js'),
			event('GLES2::ReadPixels', 1130, 20),
			event('RunTask', 1250, 4),
			event('RunMicrotasks', 1260, 30),
			event('RunTask', 1300, 60),
			...compile,
			event('v8.evaluateModule', 1300, 9, `https://site${library}`),
			event('v8.evaluateModule', 1320, 5, `https://site${worker}`, 2),
			event('RunTask', 1320, 200, undefined, 2),
			event('RunTask', 1600, 70)
		],
		[
			{ path: '/', size: 600_000, ...file },
			{ path: library, size: 600_000, ...file },
			{ path: worker, size: 1, ...file }
		],
		[
			mark('usable', 100),
			mark('can guess', 145),
			mark('map frame', 300, ['named', 'pen']),
			mark('map visible', 600)
		],
		'can guess',
		'map visible'
	);
	expect(lines).toEqual([
		'file /_app/chunks/map.js: asked 10, first byte 20, end 30',
		'file /_app/workers/worker.js: asked 10, first byte 20, end 30',
		'v8.compileModule /_app/chunks/map.js: 340 to 344, main thread',
		'v8.evaluateModule /_app/chunks/map.js: 350 to 359, main thread',
		'v8.evaluateModule /_app/workers/worker.js: 370 to 375, other thread',
		'compiled or started between the two marks: v8.compileModule /_app/chunks/map.js: 340 to 344, main thread; v8.evaluateModule /_app/chunks/map.js: 350 to 359, main thread; v8.evaluateModule /_app/workers/worker.js: 370 to 375, other thread',
		'mark can guess: 145',
		'mark map frame: 300, waiting for named pen',
		'mark map visible: 600',
		'work between the two marks: 198 ms in 5 tasks, 103 ms of it scripts',
		'work: start 150, length 100, 20 of it waiting for the drawing: FunctionCall 60 /_app/chunks/map.js',
		'work: start 310, length 30, 0 of it waiting for the drawing: RunMicrotasks 30 no file',
		'work: start 350, length 60, 0 of it waiting for the drawing: v8.evaluateModule 9 /_app/chunks/map.js'
	]);
});

test('a trace without its first mark says so', () => {
	expect(loadTrace([], [], [], 'a', 'b')).toEqual(['no page start in the trace']);
});
