/* Sim's time: the state at a simulation time, from a closed form (at) or by steps from init (step); a duration makes it loop and
   lets a knob scrub it. A Sim with neither has no time: its state is init's, changed only by the reader. */
import type { SimValues } from "./sim-params.tsx";

/** The props that say how a Sim's state follows from time and its params. */
export interface SimTime<S> {
	init?: (p: SimValues) => S;
	at?: (t: number, p: SimValues) => S;
	/** Returns the next state, or changes `state` in place and returns nothing (inferred as void). */
	step?:
		| ((state: S, dt: number, p: SimValues) => S | undefined)
		| ((state: S, dt: number, p: SimValues) => void);
	duration?: number;
	maxDt?: number;
	still?: number;
}

const DEFAULT_DT = 1 / 60;
/** Whether `n` is a positive finite number: a step of 0 or less (or NaN) would never end the loop in advance. */
export const positive = (n: number | undefined): n is number =>
	n !== undefined && Number.isFinite(n) && n > 0;

/** Whether the Sim moves in time, so it has a clock and Play. */
export function hasTime<S>(props: SimTime<S>): boolean {
	return !!(props.at || props.step);
}

/** `state` advanced by `dt` in steps of at most `maxDt` (the default for one pack refused, so no frame can hang). */
export function advance<S>(props: SimTime<S>, state: S, dt: number, p: SimValues): S {
	const maxDt = positive(props.maxDt) ? props.maxDt : DEFAULT_DT;
	let left = dt;
	let s = state;
	while (left > 1e-9 && props.step) {
		const d = Math.min(left, maxDt);
		s = props.step(s, d, p) ?? s;
		left -= d;
	}
	return s;
}

/** The state at time `t` from the start: the closed form's, else init's stepped to t. */
export function stateAt<S>(props: SimTime<S>, t: number, p: SimValues): S {
	if (props.at) {
		return props.at(t, p);
	}
	const start = props.init ? props.init(p) : (undefined as S);
	return advance(props, start, t, p);
}

/** `t` wrapped into one loop of `duration`, when there is one. */
export const looped = (t: number, duration?: number): number =>
	positive(duration) ? t - duration * Math.floor(t / duration) : t;

/** The still frame's time: `still`, inside the loop. */
export function stillTime<S>(props: SimTime<S>): number {
	return looped(props.still ?? 0, props.duration);
}

/** The clock's moving state: its time and the state there. */
export interface Moving<S> {
	time: number;
	state: S;
}

/** Moves `m` on by `dt`; a step Sim that loops starts again from init at the loop's end. */
export function tick<S>(props: SimTime<S>, m: Moving<S>, dt: number, p: SimValues) {
	const t = m.time + dt;
	m.time = looped(t, props.duration);
	if (props.at) {
		m.state = props.at(m.time, p);
	} else if (m.time < t - 1e-9) {
		m.state = stateAt(props, m.time, p);
	} else {
		m.state = advance(props, m.state, dt, p);
	}
}

/** pack's error for time props the clock cannot run, saying what to write; nothing when they can. */
export function timeProblem<S>(props: SimTime<S> & { pointer?: unknown; orbit?: unknown }) {
	if (props.maxDt !== undefined && !positive(props.maxDt)) {
		return `maxDt is ${props.maxDt}: give the longest step as a positive number of simulation time (default 1/60)`;
	}
	if (props.duration !== undefined && !positive(props.duration)) {
		return `duration is ${props.duration}: give one loop's simulation time as a positive number`;
	}
	if (props.at && props.step) {
		return "give at (the state at time t) or step (the state a step later), not both";
	}
	if (props.pointer && props.orbit) {
		return "pointer and orbit both take drags on the canvas: give one";
	}
	return undefined;
}
