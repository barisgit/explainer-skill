/* What a Sim's handles mean: each as its knob shows it (a param's value or the time placed along its rail), and what a knob's drag or
   key asks for (a param's new index, a new time, a free knob's new point). Pure: the Sim applies the answers. */
import { leafText } from "../leaves/labels.ts";
import { along, type KnobAct, project, type SimHandle, type Spot } from "./knobs.tsx";
import { type ShownParam, type SimValues, simFail } from "./sim-params.tsx";
import { positive } from "./sim-time.ts";

/** How far an arrow key drags a free knob, in CSS pixels. */
const KEY_STEP = 8;
/** A time knob's key step is this part of the loop. */
const TIME_STEPS = 50;

/** What a knob's place depends on. */
export interface KnobContext {
	sim: string;
	shown: Map<string, ShownParam>;
	values: SimValues;
	time: number;
	duration?: number | undefined;
}

function paramSpot(c: KnobContext, handle: Extract<SimHandle, { param: string }>): Spot {
	const shown = c.shown.get(handle.param);
	if (!shown) {
		return simFail(c.sim, `a handle names param "${handle.param}", which it has not`);
	}
	const max = shown.values.length - 1;
	const now = Math.max(0, shown.values.indexOf(c.values[handle.param] ?? Number.NaN));
	const stops = handle.stops;
	if (stops && stops.length !== shown.values.length) {
		return simFail(
			c.sim,
			`the "${handle.param}" handle's stops need one place per value: ${shown.values.length}`,
		);
	}
	const [x, y] = along(handle.rail, stops?.[now] ?? (max ? now / max : 0));
	const label = handle.label ?? shown.param.label;
	const text = shown.texts[now] ?? "";
	return {
		key: `param:${handle.param}`,
		kind: "param",
		x,
		y,
		label,
		rail: handle.rail,
		...(stops && { stops }),
		now,
		max,
		text,
	};
}

function timeSpot(c: KnobContext, handle: Extract<SimHandle, { time: true }>): Spot {
	const d = c.duration;
	if (!positive(d)) {
		return simFail(c.sim, "a time handle scrubs one loop: give the Sim a duration");
	}
	const [x, y] = along(handle.rail, c.time / d);
	const label = handle.label ?? leafText("time");
	return {
		key: "time",
		kind: "time",
		x,
		y,
		label,
		rail: handle.rail,
		now: +c.time.toFixed(2),
		max: d,
	};
}

/** Each handle as its knob shows it. */
export const spotsOf = (c: KnobContext, handles: SimHandle[]): Spot[] =>
	handles.map((handle, i): Spot => {
		if ("param" in handle) {
			return paramSpot(c, handle);
		}
		if ("time" in handle) {
			return timeSpot(c, handle);
		}
		const { x, y, label } = handle;
		return { key: `free:${handle.id ?? i}`, kind: "free", x, y, label };
	});

/** A slider step as a move along `max`: one, a tenth (a page), or all of it (Home, End). */
const stepBy = (step: number, max: number, one: number): number => {
	const size = Math.abs(step);
	return Math.sign(step) * (size >= 1e9 ? max : size === 10 ? Math.max(one, max / 10) : one);
};

/** The index of the stop nearest `f`. */
const nearestStop = (stops: number[], f: number): number =>
	stops.reduce(
		(best, stop, i) => (Math.abs(stop - f) < Math.abs((stops[best] ?? 0) - f) ? i : best),
		0,
	);

/** The index a param knob asks for: the rail's nearest value, or its value moved by a slider's step. */
export function paramIndex(act: KnobAct, spot: Spot): number | undefined {
	const max = spot.max ?? 0;
	if ("to" in act && spot.rail) {
		const f = project(spot.rail, ...act.to);
		return spot.stops ? nearestStop(spot.stops, f) : f * max;
	}
	return "step" in act ? (spot.now ?? 0) + Math.round(stepBy(act.step, max, 1)) : undefined;
}

/** The time a time knob asks for, inside the loop of `duration`. */
export function scrubTime(act: KnobAct, spot: Spot, time: number, duration: number): number {
	let t = time;
	if ("to" in act && spot.rail) {
		t = project(spot.rail, ...act.to) * duration;
	} else if ("step" in act) {
		t += stepBy(act.step, duration, duration / TIME_STEPS);
	}
	return Math.min(Math.max(t, 0), duration * (1 - 1e-9));
}

/** The point a free knob asks for, inside the canvas of `size`. */
export function freeTarget(
	act: KnobAct,
	spot: Spot,
	size: { w: number; h: number },
): { x: number; y: number; w: number; h: number } | undefined {
	const to: [number, number] | undefined =
		"to" in act
			? act.to
			: "by" in act
				? [spot.x + act.by[0] * KEY_STEP, spot.y + act.by[1] * KEY_STEP]
				: undefined;
	return (
		to && {
			x: Math.min(size.w, Math.max(0, to[0])),
			y: Math.min(size.h, Math.max(0, to[1])),
			...size,
		}
	);
}
