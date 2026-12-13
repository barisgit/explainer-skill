/* What a Sim's handles mean: each as its knob shows it (a param's value or the time placed along its rail), and what a knob's drag or
   key asks for (a param's new index, a new time, a free knob's new point). Pure: the Sim applies the answers. */
import { leafText } from "../leaves/labels.ts";
import type { StageView } from "../leaves/stage.tsx";
import type { Camera } from "../scene.ts";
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
	const rail = "rail" in handle ? handle.rail : undefined;
	const shown = c.shown.get(handle.param);
	if (!shown) {
		return simFail(c.sim, `a handle names param "${handle.param}", which it has not`);
	}
	const max = shown.values.length - 1;
	const now = Math.max(0, shown.values.indexOf(c.values[handle.param] ?? Number.NaN));
	const stops = "stops" in handle ? handle.stops : undefined;
	if (stops && stops.length !== shown.values.length) {
		return simFail(
			c.sim,
			`the "${handle.param}" handle's stops need one place per value: ${shown.values.length}`,
		);
	}
	const [x, y] =
		"rail" in handle
			? along(handle.rail, stops?.[now] ?? (max ? now / max : 0))
			: [handle.x, handle.y];
	const label = handle.label ?? shown.param.label;
	const text = shown.texts[now] ?? "";
	return {
		key: `param:${handle.param}${handle.id ? `:${handle.id}` : ""}`,
		kind: "param",
		name: handle.param,
		x,
		y,
		label,
		tone: handle.tone,
		r: handle.r,
		...(rail && { rail }),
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
		name: "time",
		x,
		y,
		label,
		tone: handle.tone,
		r: handle.r,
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
		const { x, y, label, tone, r } = handle;
		const name = handle.id ?? String(i);
		return { key: `free:${name}`, kind: "free", name, x, y, label, tone, r };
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
		return f === undefined ? undefined : spot.stops ? nearestStop(spot.stops, f) : f * max;
	}
	return "step" in act ? (spot.now ?? 0) + Math.round(stepBy(act.step, max, 1)) : undefined;
}

/** The time a time knob asks for, inside the loop of `duration`. */
export function scrubTime(act: KnobAct, spot: Spot, time: number, duration: number): number {
	let t = time;
	if ("to" in act && spot.rail) {
		const f = project(spot.rail, ...act.to);
		t = f === undefined ? time : f * duration;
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

/** The params knobs drag, as one string ("load probe"): their controls are left out from under the figure. */
export const knobbedOf = (spots: Spot[]): string =>
	[...new Set(spots.flatMap((s) => (s.kind === "param" ? [s.name] : [])))].join(" ");

/** The canvas-less call's stand-in for view.ctx: any use of it throws this, which tells pack the knobs wait for the canvas. */
const NO_CANVAS = new Error("handles needs the canvas");
const noCanvas = new Proxy({} as CanvasRenderingContext2D, {
	get() {
		throw NO_CANVAS;
	},
});

/** Fails, saying what to write, on a knob off any rail when the Sim has no drag to move it. */
export function needsDrag(sim: string, handles: SimHandle[], drag: unknown) {
	const placed = handles.find((h) => !("rail" in h));
	if (placed && !drag) {
		const name = "param" in placed ? `"${placed.param}" ` : "id" in placed ? `"${placed.id}" ` : "";
		simFail(
			sim,
			`the ${name}knob at { x, y } moves only through drag: give the Sim drag={...}, a "use client" export (state, id, to, p) => params to set or a change to state, or put the knob on a rail`,
		);
	}
}

/** The room a lab's drawing keeps at the canvas's start edge and top for its axis, in CSS pixels. */
export type SimInset = { left?: number; top?: number };
/** What is wrong with a Sim's inset, if anything: it needs a lab to line up, and each side a px length of 0 or more (pack's JSON check already refuses NaN and Infinity). */
export function insetProblem({
	inset,
	lab,
}: {
	inset?: SimInset | undefined;
	lab?: boolean | undefined;
}) {
	if (!inset) {
		return undefined;
	}
	if (!lab) {
		return "inset lines up a lab's row, caption, readout and panel: add lab, or drop inset";
	}
	const bad = Object.entries(inset).find(([, px]) => !(px >= 0));
	return bad && `inset.${bad[0]} is ${bad[1]}: give a length in px, 0 or more`;
}
export const insetOf = ({ inset }: { inset?: SimInset | undefined }) => ({
	left: inset?.left ?? 0,
	top: inset?.top ?? 0,
});

/**
 * The params `handles` puts knobs on at `state`, asked in a nominal 720 px view without a canvas, so pack and hydration both
 * leave out their controls from the start; "" when handles uses view.ctx, and then the first paint decides. Any other throw is
 * pack's error, naming the Sim.
 */
export function nominalKnobbed<S>(
	sim: {
		id: string;
		handles: (
			state: S,
			p: SimValues,
			view: StageView & { camera?: Camera; inset: Required<SimInset> },
		) => SimHandle[];
		inset?: SimInset | undefined;
		drag?: unknown;
		aspect?: number | [number, number] | undefined;
		orbit?: Camera | undefined;
	},
	state: S,
	p: SimValues,
): string {
	const { aspect = 2, orbit } = sim;
	const w = 720;
	const h = w / (Array.isArray(aspect) ? aspect[0] : aspect);
	const theme = {
		...{ color: () => "#000", rgb: (): [number, number, number] => [0, 0, 0] },
		...{ font: "13px sans-serif", dark: false },
	};
	const none = () => undefined;
	const drawing = { line: none, dot: none, label: () => 0, arrow: none };
	const view = { ctx: noCanvas, w, h, theme, still: true, ...drawing };
	let handles: SimHandle[];
	try {
		handles = sim.handles(state, p, {
			...view,
			inset: { left: sim.inset?.left ?? 0, top: sim.inset?.top ?? 0 },
			...(orbit && { camera: orbit }),
		});
	} catch (error) {
		if (error === NO_CANVAS) {
			return "";
		}
		return simFail(sim.id, `handles threw ${error instanceof Error ? error.message : error}`);
	}
	needsDrag(sim.id, handles, sim.drag);
	return [...new Set(handles.flatMap((handle) => ("param" in handle ? [handle.param] : [])))].join(
		" ",
	);
}

/** The most values a rail marks with a tick each: more read as a solid line. */
const MAX_TICKS = 13;

/**
 * The path a knob in the reader's hands moves along, drawn under the figure while it is: its rail, a faint line in the knob's
 * tone, with a tick at each value a short list offers.
 */
export function railGuide(view: StageView, spot: Spot) {
	const rail = spot.rail;
	if (!rail) {
		return;
	}
	const color = spot.tone ? `--${spot.tone}` : "--ink";
	const [x0, y0, x1, y1] = rail;
	view.line(
		[
			[x0, y0],
			[x1, y1],
		],
		{ color, width: 2, alpha: 0.3 },
	);
	const max = spot.max ?? 0;
	const count = spot.kind === "param" ? max + 1 : 0;
	if (count < 2 || count > MAX_TICKS) {
		return;
	}
	const length = Math.hypot(x1 - x0, y1 - y0) || 1;
	const [nx, ny] = [(-(y1 - y0) / length) * 5, ((x1 - x0) / length) * 5];
	for (let i = 0; i < count; i++) {
		const [x, y] = along(rail, spot.stops?.[i] ?? i / max);
		view.line(
			[
				[x - nx, y - ny],
				[x + nx, y + ny],
			],
			{ color, width: 1.5, alpha: 0.45 },
		);
	}
}

/** The knob in the reader's hands once knob `i` came into them (`on`) or left them; -1 for none. */
export const nextActive = (active: number, i: number, on: boolean): number =>
	on ? i : active === i ? -1 : active;
