import { gpuWait, scripts, type TraceEvent } from './script-time.ts';

type SentFile = { path: string; size: number; asked: number; firstByte: number; end: number };
type Mark = { name: string; at: number; waiting: unknown };

const endOf = ({ ts, dur = 0 }: TraceEvent) => ts + dur;
const ms = (microseconds: number) => Math.round(microseconds / 1000);
const addressOf = (event: TraceEvent | undefined) =>
	(event?.args?.fileName || event?.args?.data?.url || 'no file').replace(/^https?:\/\/[^/]+/u, '');
const compiles = /^v8\.(compile|evaluate|parseOnBackground)|^EvaluateScript$/u;

const wholeEvents = (events: TraceEvent[]) => {
	const open = new Map<string, TraceEvent[]>();
	return events.flatMap((event) => {
		const thread = `${event.pid}:${event.tid}`;
		const begun = open.get(thread) ?? [];
		open.set(thread, begun);
		if (event.ph === 'B') begun.push(event);
		const start = event.ph === 'E' ? begun.pop() : undefined;
		if (!start) return event.ph === 'X' ? [event] : [];
		const args = { ...start.args, ...event.args };
		return [{ ...start, ph: 'X', dur: event.ts - start.ts, args }];
	});
};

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
			const named = inside(main, script).find((event) => addressOf(event) !== 'no file');
			return `${script.name} ${ms(script.dur ?? 0)} ${addressOf(named)}`;
		});
	const inner = held
		.filter((event) => event !== task)
		.toSorted((a, b) => (b.dur ?? 0) - (a.dur ?? 0))[0];
	return `${total(waits)} of it waiting for the drawing: ${ran.join(', ') || `no script, ${inner?.name ?? task.name}`}`;
};

const shownMark = ({ name, at, waiting }: Mark) =>
	`mark ${name}: ${Math.round(at)}${Array.isArray(waiting) && waiting.length > 0 ? `, waiting for ${waiting.join(' ')}` : ''}`;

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
	const timed = wholeEvents(events.toSorted((a, b) => a.ts - b.ts)).filter(
		({ pid }) => pid === zero.pid
	);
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
	const names = new Set(big.map(({ path }) => path));
	const compiled = timed.filter(({ name }) => compiles.test(name));
	const told = (event: TraceEvent) =>
		`${event.name} ${addressOf(event)}: ${at(event.ts)} to ${at(endOf(event))}, ${event.tid === zero.tid ? 'main thread' : 'other thread'}`;
	const meanwhile = compiled.filter(
		(event) => exact(endOf(event)) > when(from) && exact(event.ts) < when(to)
	);
	return [
		...files
			.filter((file) => big.includes(file) || /\/(streets|places|landmarks)\./u.test(file.path))
			.map(
				(file) =>
					`file ${file.path}: asked ${file.asked}, first byte ${file.firstByte}, end ${file.end}`
			),
		...compiled.filter((event) => names.has(addressOf(event))).map((event) => told(event)),
		`compiled or started between the two marks: ${meanwhile.map((event) => told(event)).join('; ') || 'nothing'}`,
		...marks
			.filter((mark) => mark.at >= when(from) && mark.at <= when(to))
			.map((mark) => shownMark(mark)),
		`work between the two marks: ${total(between)} ms in ${between.length} tasks, ${total(outermost(between.flatMap((task) => inside(main, task)).filter(({ name }) => scripts.has(name))))} ms of it scripts`,
		...tasks.map(
			(task) => `work: start ${at(task.ts)}, length ${ms(task.dur ?? 0)}, ${scriptsOf(main, task)}`
		)
	];
};
