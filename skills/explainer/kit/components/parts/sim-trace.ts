/* Sim's trace: a quantity sampled as the clock runs, kept for the last `span` of simulation time, and drawn as a small line over
   time on a Stage, the newest value written at its end. Time going back (a restart, a loop's wrap, a scrub) starts it empty. */
import type { StageView } from "../leaves/stage.tsx";
import type { SimValues } from "./sim-params.tsx";
import { advance, type SimTime, stateAt } from "./sim-time.ts";

/** The samples kept: one per span / SAMPLES of simulation time at most, so any speed fills the same ring. */
const SAMPLES = 1024;

/** What trace returns: one number, or named ones the reader picks between. */
export type TraceValue = number | Record<string, number>;

export interface Recorder {
	keys: string[];
	span: number;
	/** The ring: times and each key's values, oldest at `head`. */
	times: Float64Array;
	values: Float64Array[];
	head: number;
	count: number;
	/** Show the entire reconstructed window until playback advances. */
	reconstructed: boolean;
	/** Each key's lowest and highest value since it was last emptied: the scale only grows, so the line never jumps. */
	lo: number[];
	hi: number[];
}

/**
 * A lab's trace takes the frame painted. When opening or seeking mid-run, fill an empty window with the run that led there
 * (from a state of its own). Printing a still frame never empties what ran.
 */
export function recordTrace<S>(
	r: Recorder,
	props: SimTime<S> & { trace?: ((state: S, p: SimValues) => TraceValue) | undefined },
	frame: { time: number; state: S },
	p: SimValues,
	fill: boolean,
) {
	const trace = props.trace;
	if (!trace || (fill && r.count)) {
		return;
	}
	const dt = r.span / (SAMPLES / 2);
	let time = fill ? Math.max(0, frame.time - r.span) : frame.time;
	let s = time < frame.time ? stateAt(props, time, p) : frame.state;
	while (time < frame.time - dt) {
		const state = s;
		sample(r, time, () => trace(state, p));
		time += dt;
		s = props.at ? props.at(time, p) : advance(props, s, dt, p);
	}
	sample(r, frame.time, () => trace(frame.state, p));
	if (fill && props.at) {
		r.reconstructed = true;
	}
}

/** The names a trace value offers ("" for a lone number). */
export const traceKeys = (value: TraceValue): string[] =>
	typeof value === "number" ? [""] : Object.keys(value);

export function recorder(keys: string[], span: number): Recorder {
	return {
		keys,
		span,
		times: new Float64Array(SAMPLES),
		values: keys.map(() => new Float64Array(SAMPLES)),
		head: 0,
		count: 0,
		reconstructed: false,
		lo: keys.map(() => Number.POSITIVE_INFINITY),
		hi: keys.map(() => Number.NEGATIVE_INFINITY),
	};
}

export function clearTrace(r: Recorder) {
	r.head = 0;
	r.count = 0;
	r.lo.fill(Number.POSITIVE_INFINITY);
	r.hi.fill(Number.NEGATIVE_INFINITY);
}

const at = (r: Recorder, i: number) => (r.head + i) % SAMPLES;

/** Adds the value at time `t` (read only when it is kept); an earlier `t` than the last empties the trace first. */
export function sample(r: Recorder, t: number, read: () => TraceValue) {
	const last = r.count ? (r.times[at(r, r.count - 1)] ?? 0) : Number.NEGATIVE_INFINITY;
	if (t < last) {
		clearTrace(r);
	} else if (t - last < r.span / SAMPLES) {
		return;
	}
	r.reconstructed = false;
	const value = read();
	const i = at(r, r.count);
	r.times[i] = t;
	r.keys.forEach((key, k) => {
		const v = typeof value === "number" ? value : (value[key] ?? Number.NaN);
		(r.values[k] as Float64Array)[i] = v;
		if (Number.isFinite(v)) {
			r.lo[k] = Math.min(r.lo[k] ?? v, v);
			r.hi[k] = Math.max(r.hi[k] ?? v, v);
		}
	});
	if (r.count < SAMPLES) {
		r.count++;
	} else {
		r.head = (r.head + 1) % SAMPLES;
	}
}

/**
 * `v` with the digits a span of `size` needs to tell values apart (two significant ones of the span), and a true minus; a
 * span below 0.001 writes three significant digits of the value instead of a run of zeros.
 */
function format(v: number, size: number): string {
	if (size < 0.001 && v !== 0) {
		return v.toPrecision(3).replace("-", "−");
	}
	const digits = Math.max(0, Math.min(3, 1 - Math.floor(Math.log10(Math.max(size, 1e-9)))));
	return (Object.is(+v.toFixed(digits), -0) ? 0 : v).toFixed(digits).replace("-", "−");
}

/** Key `k`'s scale since the trace was emptied, padded so the line keeps off the edges; a flat line sits in the middle. */
function scale(r: Recorder, k: number) {
	const lo = r.lo[k] ?? 0;
	const hi = r.hi[k] ?? 0;
	const size = hi - lo || Math.abs(hi) || 1;
	const pad = hi === lo ? size / 2 : size * 0.08;
	return { lo, hi, size, from: lo - pad, to: hi + pad };
}

/** Key `k`'s samples from time `from` on, as points `x` and `y` place. */
function pointsOf(
	r: Recorder,
	k: number,
	from: number,
	x: (t: number) => number,
	y: (v: number) => number,
) {
	const values = r.values[k] ?? new Float64Array();
	const points: [number, number][] = [];
	for (let i = 0; i < r.count; i++) {
		const t = r.times[at(r, i)] ?? 0;
		const value = values[at(r, i)] ?? Number.NaN;
		if (t >= from && Number.isFinite(value)) {
			points.push([x(t), y(value)]);
		}
	}
	return points;
}

function windowStart(r: Recorder, now: number, sweep: boolean) {
	// At a window's exact end keep the completed sweep visible until time advances again.
	return sweep && !r.reconstructed
		? Math.max(0, Math.ceil(now / r.span) - 1) * r.span
		: Math.max(r.times[r.head] ?? 0, now - r.span);
}

/**
 * Key `k`'s line over the last span, the newest sample at its end with its value; the scale's ends written small beside it.
 * It fills from the left, then rolls; `sweep` (reduced motion) instead draws each span from the left again, so nothing crawls.
 */
export function drawTrace(v: StageView, r: Recorder, k: number, sweep: boolean) {
	if (!(r.count && Number.isFinite(r.lo[k] ?? Number.NaN))) {
		return;
	}
	const { lo, hi, size, from: bottom, to: top } = scale(r, k);
	const newest = r.values[k]?.[at(r, r.count - 1)] ?? Number.NaN;
	const ends = hi > lo ? [hi, lo] : [];
	// The column on the right takes the widest of its texts, so none is cut at the panel's edge.
	v.ctx.font = `600 12px ${v.theme.font}`;
	const room = Math.max(...[newest, ...ends].map((n) => v.ctx.measureText(format(n, size)).width));
	const plotW = v.w - Math.ceil(room) - 12;
	const y = (value: number) => 6 + (1 - (value - bottom) / (top - bottom)) * (v.h - 12);
	const now = r.times[at(r, r.count - 1)] ?? 0;
	const from = windowStart(r, now, sweep);
	// The time axis: at 0 when the scale spans it, through the value while it has not changed (the still frame, before Play,
	// so the window the line will run along shows), else along the bottom.
	const axis = bottom < 0 && top > 0 ? y(0) : hi > lo ? v.h - 6 : y(newest);
	v.line(
		[
			[0, axis],
			[plotW, axis],
		],
		{ color: "--rule" },
	);
	// The line starts its head's radius in, so the first dot is whole.
	const points = pointsOf(r, k, from, (t) => 4 + ((t - from) / r.span) * (plotW - 4), y);
	v.line(points, { width: 1.5 });
	const head = points.at(-1);
	if (head && Number.isFinite(newest)) {
		v.dot(head[0], head[1], { r: 3.5, color: "--accent" });
		v.label(format(newest, size), plotW + 8, head[1], { align: "left", weight: 600, size: 12 });
	}
	// The scale's ends, small in the same column, unless the newest value is written there.
	for (const end of ends.filter((e) => !head || Math.abs(y(e) - head[1]) > 14)) {
		v.label(format(end, size), plotW + 8, y(end), { align: "left", color: "--muted", size: 11 });
	}
}
