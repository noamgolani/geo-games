import { gpuWait, scripts, type TraceEvent } from './script-time.ts';

type SentFile = { path: string; size: number; asked: number; firstByte: number; end: number };
type Mark = { name: string; at: number; waiting: unknown };

const endOf = ({ ts, dur = 0 }: TraceEvent) => ts + dur;
const ms = (microseconds: number) => Math.round(microseconds / 1000);
const fileOf = (event: TraceEvent | undefined) =>
	event?.args?.data?.url?.split('/').at(-1) ?? 'no file';

const outermost = (events: TraceEvent[]) => {
	let until = -Infinity;
	return events
		.toSorted((a, b) => a.ts - b.ts || endOf(b) - endOf(a))
		.filter((event) => {
			if (event.ts < until) return false;
			until = endOf(event);
			return true;
		});
};

const inside = (events: TraceEvent[], outer: TraceEvent) =>
	events.filter((event) => event.ts >= outer.ts && endOf(event) <= endOf(outer));

const total = (events: TraceEvent[]) => ms(events.reduce((sum, { dur = 0 }) => sum + dur, 0));

const scriptsOf = (main: TraceEvent[], task: TraceEvent) => {
	const held = inside(main, task);
	const waits = outermost(held.filter(({ name }) => gpuWait.test(name)));
	const ran = outermost(held.filter(({ name }) => scripts.has(name)))
		.filter(({ dur = 0 }) => dur >= 2000)
		.map((script) => {
			const named = inside(main, script).find((event) => event.args?.data?.url);
			return `${script.name} ${ms(script.dur ?? 0)} ${fileOf(named)}`;
		});
	const inner = held
		.filter((event) => event !== task)
		.toSorted((a, b) => (b.dur ?? 0) - (a.dur ?? 0))[0];
	return `${total(waits)} of it waiting for the drawing: ${ran.join(', ') || `no script, ${inner?.name ?? task.name}`}`;
};

export const loadTrace = (
	events: TraceEvent[],
	files: SentFile[],
	marks: Mark[],
	from: string,
	to: string
) => {
	const zero = events.find(({ name }) => name === 'page start');
	if (!zero) return ['no page start in the trace'];
	const exact = (ts: number) => (ts - zero.ts) / 1000 + (zero.args?.data?.startTime ?? 0);
	const at = (ts: number) => Math.round(exact(ts));
	const when = (name: string) => marks.find((mark) => mark.name === name)?.at ?? Infinity;
	const timed = events.filter(({ ph, pid }) => ph === 'X' && pid === zero.pid);
	const main = timed.filter(({ tid }) => tid === zero.tid);
	const tasks = outermost(main.filter(({ dur = 0 }) => dur >= 5000)).filter(
		(task) => exact(endOf(task)) > when(from) && exact(task.ts) < when(to)
	);
	const between = outermost(main).filter(
		(task) => exact(task.ts) >= when(from) && exact(task.ts) < when(to)
	);
	const big = files.filter(
		({ path, size }) => path.includes('/workers/') || (path.endsWith('.js') && size > 500_000)
	);
	const names = new Set(big.map(({ path }) => path.split('/').at(-1)));
	return [
		...files
			.filter((file) => big.includes(file) || /\/(streets|places|landmarks)\./u.test(file.path))
			.map(
				(file) =>
					`file ${file.path.split('/').at(-1)}: asked ${file.asked}, first byte ${file.firstByte}, end ${file.end}`
			),
		...timed
			.filter((event) => /^v8\.(compile|evaluate)Module$/u.test(event.name))
			.filter((event) => names.has(fileOf(event)) && (event.dur ?? 0) >= 1000)
			.map(
				(event) =>
					`${event.name} ${fileOf(event)}: ${at(event.ts)} to ${at(endOf(event))}, ${event.tid === zero.tid ? 'main thread' : 'worker thread'}`
			),
		...marks
			.filter((mark) => mark.at >= when(from) && mark.at <= when(to))
			.map(
				({ name, at: time, waiting }) =>
					`mark ${name}: ${Math.round(time)}${Array.isArray(waiting) && waiting.length > 0 ? `, waiting for ${waiting.join(' ')}` : ''}`
			),
		`work between the two marks: ${total(between)} ms in ${between.length} tasks, ${total(outermost(between.flatMap((task) => inside(main, task)).filter(({ name }) => scripts.has(name))))} ms of it scripts`,
		...tasks.map(
			(task) => `work: start ${at(task.ts)}, length ${ms(task.dur ?? 0)}, ${scriptsOf(main, task)}`
		)
	];
};
