/* Sim: a live figure: a canvas drawn from a state, knobs to drag on it, sliders under it, Play when it moves in time.
   pendulum.tsx
     "use client";
     import type { SimHandle, SimValues, SimView } from "kit";
     type Swing = { angle: number };
     export const swingAt = (t: number, p: SimValues): Swing => ({ angle: 0.5 * Math.cos(Math.sqrt(9.8 / (p.len ?? 1)) * t) });
     export const swingReadout = (s: Swing) => `${Math.round((s.angle * 180) / Math.PI)}°`;
     // The bob at length len along the string, which hangs from (w / 2, 20).
     const at = (v: SimView, a: number, len: number): [number, number] => {
       const r = (len / 2) * (v.h - 40);
       return [v.w / 2 + r * Math.sin(a), 20 + r * Math.cos(a)];
     };
     export function swingDraw(v: SimView, s: Swing, p: SimValues) {
       const [x, y] = at(v, s.angle, p.len ?? 1);
       v.line([[v.w / 2, 20], [x, y]]);
       v.dot(x, y, { r: 10, color: "--accent" });
       v.label(`${p.len} m`, x + 16, y, { align: "left", color: "--muted" });
     }
     // The bob is the knob (r: its radius), on a rail along the string: dragging it sets the length.
     export const swingKnobs = (s: Swing, _p: SimValues, v: SimView): SimHandle[] =>
       [{ param: "len", rail: [...at(v, s.angle, 0.5), ...at(v, s.angle, 2)], tone: "accent", r: 10 }];
   page.mdx
     import { Sim } from "kit";
     import { swingAt, swingDraw, swingKnobs, swingReadout } from "./pendulum.tsx";

     <Sim id="swing" label="A pendulum swinging" params={[{ id: "len", label: "Length", range: [0.5, 2, 0.1], value: 1, format: { unit: "m" } }]}
       at={swingAt} duration={6} draw={swingDraw} handles={swingKnobs} readout={swingReadout} />
   Every function given to Sim must be exported by a "use client" module, the one the page imports it from (a model.ts that
   exports them needs the directive too). p is the params by id (SimValues: numbers; a choice gives its index, or its values
   entry). init, at, step and readout also run while pack renders (the readout at the still frame is in the file), so they
   must not touch window or document; draw, drag and pointer run only in the browser, and handles there too but for one call
   without view.ctx, to learn which params have knobs.
     at        (t, p) => state at simulation time t (your unit: seconds unless rate says otherwise): a closed form. Or init
               (p) => the state at time 0 (put sources and starting conditions there: the still frame steps on from it)
               and step (state, dt, p) => next state (change it in place or return a new one); dt is at most maxDt
               (default 1/60), the clock splitting longer frames. Neither: no time, no Play, and Reset (how it opened,
               params too) once the reader changes something; its state is init(p) again on each param change, so it follows
               the controls live (what a drag moved in the state starts over: keep such a place in a param, control: false)
     duration  one loop's simulation time. With at, a Time slider under the drawing pauses and seeks, including the exact end
               (End shows the whole run). Play continues and wraps, Reset returns to still. A time knob replaces the slider.
               A step Sim loops without the slider
     draw      (view, state, p): view { ctx, w, h, theme, still, inset, camera } and a pen: line([[x, y], ...]), dot(x, y),
               label(text, x, y) (outlined in the page's tone, so it reads over lines), arrow(x0, y0, x1, y1), each with a
               style { color, fill (closes and fills a line; "none" makes a dot a ring), width, dash, alpha, r, size, weight,
               align, halo }; CSS pixels, colours as tokens ("--info": kit theme lists them; an unknown one warns) or CSS
               colours; theme.color(token) and theme.rgb(token) for ctx itself; still is the still frame (print, reduced
               motion); camera the orbit's, for kit scene; inset the lab's { left, top } (below), 0 without
     readout   (state, p) => text: the key number, small inside the figure's top left, announced while paused
     handles   (state, p, view) => knobs on the canvas, in CSS pixels (scene(view).point(p3) for a 3D one), each one of:
               { param: "len", rail: [x0, y0, x1, y1] }  the param's knob: its place along the rail is the value (start = first
                                                        value); a list snaps to its values, evenly spaced unless stops gives
                                                        each one's place (0 to 1)
               { param: "load", x, y }                  the param's knob where you put it; drag gets its moves (below)
               { time: true, rail }                     scrubs the time (needs duration)
               { id: "probe", x, y, label }             free: drag moves it in your state, or returns params to set
               and any of them tone: "accent" | "info" | "ok" | "warn" | "bad", the knob's colour (ink by default), and r: the
               radius of the part you draw there (a wire, a charge): the knob is then that part, a ring round it, not a disc
               over it. A rail shows while its knob is pointed at, held or focused. Two knobs on one param need an id each
               (mirrored rails: either wire moves the pair). A param's knob replaces its control under the figure (control:
               true shows both, control: false neither, for a param only a drag sets, such as a place's y); param and time
               knobs are sliders to the keyboard (arrows, Page, Home, End), free knobs move 8 px per arrow
     drag      (state, id, { x, y, w, h }, p) => params?: a free or placed knob (which needs it) dragged to (x, y), id its id or param;
               CSS pixels in the w x h canvas, so your units are x / w * width (the width your draw maps to w):
                 export const probeDrag = (s: Probe, id: string, to: SimPoint) => { s.x = to.x; };       // moves the state
                 export const loadDrag = (_s: Line, _id: string, to: SimPoint) => ({ load: to.y / 40 }); // the nearest load
     orbit     { yaw, pitch, zoom? } in degrees: dragging the canvas (a phone: sideways) turns view.camera, which kit scene
               draws with, its fit never larger than at this camera (view.authored); this camera is the still frame and print's.
               pointer ({ kind, x, y, w, h }) => redraw? takes the canvas's raw presses instead (one of the two)
   params    optional: sliders and switches under the figure, each { id, label, value? } and one of range: [min, max, step]
             (format: { digits, unit }), values: [...] and texts?: [...] (a list: a log scale, a few loads), or choice: ["A", "B"]
   still     the time it opens at (default 0), also the frame print and reduced motion show until Play: pick the moment that tells
             the story. Once the reader drags something, the still frame is their arrangement
   aspect    width / height of the canvas (default 2), or [desktop, phone] (default [2, 1.25]); a box taller than 60% of
             the screen is narrowed instead, so the figure and its controls stay in sight
   rate      simulation time per second (default 1); speeds={[0.5, 1, 2]} adds a speed switch; restartOn ids of params that start
             it again with time (the others apply from the next frame). Children (Markdown between the tags) are its caption.
   lab       a panel beside the figure (under it on a phone) for a Sim with many params; Play, Step and speeds (default
             [0.25, 1, 2]) under the figure. The row, caption, text readout and the panel's top stand on the canvas's start
             edge and top, moved in by inset. With it:
     inset    { left, top } in CSS px (default 0): the room your plot keeps for its y axis and tick labels. The row, caption,
              readout and panel line up on that edge and draw gets it as view.inset, so draw from it: x0 = view.inset.left.
              A lab only; outside the lab Play stays in the corner unless it shares a row with the Time slider
     readout  may return named texts ({ Energy: "12 J", ... }), listed in the panel
     group    on a param: params sharing a group sit under its name, the first group open, later ones folded with their values
     presets  [{ label: "Chaotic", values: { th1: 130 } }]: buttons that set those params (nearest values) and start again
     trace    (state, p) => a number, or named numbers to switch between, drawn over time, cleared when it starts again; a
              Sim without lab ignores it
     traceWindow  the simulation time the trace shows (default 10)
       <Sim lab id="pend" label="A double pendulum" init={pendInit} step={pendStep} draw={pendDraw} readout={pendReadout}
         trace={pendTrace} presets={[{ label: "Wide", values: { th1: 90 } }]}
         params={[{ id: "th1", label: "Upper angle", range: [-180, 180, 1], value: 90 },
                  { id: "g", label: "Gravity", group: "Surroundings", range: [1, 25, 0.1], value: 9.8 }]} />
   Helpers to import from "kit" in your module, each carried only when imported: rk4 (a step for step: kit integrate), fieldLines,
   fieldAt and potential (charges' field: kit field), heatmap (a quantity as a colour ramp: kit heatmap), scene (3D: kit scene).
   Params are kept across reloads (kit keep), a knob's too; check: set:#swing-len=1.5 sets one (its knob follows),
   click:'#swing [data-play]' plays, set:'#swing .player input[type=range]=6' shows the last frame.
   Props are JSON (no Infinity: use a large stand-in your module treats as unbounded). Without scripts the canvas is empty. */
"use client";
import type { ComponentChildren } from "preact";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { leafText } from "./leaves/labels.ts";
import { Readout } from "./leaves/readout.tsx";
import {
	reducedMotion,
	Stage,
	type StageHandle,
	type StagePointer,
	type StageProps,
	type StageView,
} from "./leaves/stage.tsx";
import { Transport, type TransportProps } from "./leaves/transport.tsx";
import {
	type KnobAct,
	Knobs,
	knobsChanged,
	placeKnob,
	type SimHandle,
	type Spot,
} from "./parts/knobs.tsx";
import { type Orbit, orbitKey, orbitPointer, orbitSpin, orbitStart } from "./parts/orbit.ts";
import {
	freeTarget,
	insetOf,
	insetProblem,
	knobbedOf,
	needsDrag,
	nextActive,
	nominalKnobbed,
	paramIndex,
	railGuide,
	type SimInset,
	scrubTime,
	spotsOf,
} from "./parts/sim-knobs.ts";
import {
	type LabParts,
	labFigure,
	type SimPreset,
	type SimReadout,
	showReadout,
	simSpeeds,
	splitReadout,
} from "./parts/sim-lab.tsx";
import {
	nearestValues,
	pickIndex,
	type ShownParam,
	SimControls,
	type SimParam,
	type SimValues,
	shownParam,
	simFail,
	startValues,
} from "./parts/sim-params.tsx";
import {
	hasTime,
	type Moving,
	type SimTime,
	stateAt,
	stillTime,
	tick,
	timeProblem,
} from "./parts/sim-time.ts";
import {
	clearTrace,
	type Recorder,
	recorder,
	recordTrace,
	type TraceValue,
	traceKeys,
} from "./parts/sim-trace.ts";
import type { Camera } from "./scene.ts";

export type { Rail, SimHandle, Tone } from "./parts/knobs.tsx";
export type { SimInset } from "./parts/sim-knobs.ts";
export type { SimPreset, SimReadout } from "./parts/sim-lab.tsx";
export type { SimParam, SimValues } from "./parts/sim-params.tsx";
/** What draw gets: Stage's view, the lab's inset and, when the Sim orbits, its camera (the authored one in the still frame, so
    print shows it) and the authored one, which caps scene's fit. */
export type SimView = StageView & { camera?: Camera; authored?: Camera; inset: Required<SimInset> };
export type SimPointer = StagePointer;
/** Where a knob was dragged to, in the canvas's CSS pixels, and the canvas's size. */
export type SimPoint = { x: number; y: number; w: number; h: number };

export interface SimProps<S> extends SimTime<S> {
	id: string;
	label: string;
	params?: SimParam[];
	draw: (view: SimView, state: S, p: SimValues) => void;
	/** A text for the figure's corner, or named texts, which a lab lists in its panel. */
	readout?: (state: S, p: SimValues) => SimReadout;
	/** The knobs, in the view's CSS pixels; the view is draw's, so scene(view).point places a knob on a 3D drawing. */
	handles?: (state: S, p: SimValues, view: SimView) => SimHandle[];
	/** Moves a free knob in your state, or returns params to set (the nearest values offered). */
	drag?:
		| ((state: S, id: string, to: SimPoint, p: SimValues) => SimValues | undefined)
		| ((state: S, id: string, to: SimPoint, p: SimValues) => void);
	pointer?: (state: S, pointer: SimPointer, p: SimValues) => boolean | undefined;
	orbit?: Camera;
	rate?: number;
	restartOn?: string[];
	speeds?: number[];
	aspect?: number | [number, number];
	/** The lab layout (kit:lab.css): a panel of presets, readouts, the trace and grouped params beside the figure. */
	lab?: boolean;
	/** How far in from the canvas's start edge and top a lab's plot starts; the row, caption, readout and panel line up there. */
	inset?: SimInset;
	presets?: SimPreset[];
	/** A quantity, or named ones, sampled as the clock runs and drawn over the last traceWindow (default 10) in the panel. */
	trace?: (state: S, p: SimValues) => TraceValue;
	traceWindow?: number;
	children?: ComponentChildren;
}

/** The longest frame the clock counts: a stalled tab resumes where it was, not with one huge step. */
const MAX_FRAME_S = 1 / 20;

/** The params as their controls show them, once the props are ones the clock can run; else pack's error. */
function shownParams<S>(props: SimProps<S>): ShownParam[] {
	const problem = timeProblem(props) ?? insetProblem(props);
	if (problem) {
		simFail(props.id, problem);
	}
	return (props.params ?? []).map((param) => shownParam(props.id, param));
}

/** The rate the clock starts at: 1× when offered, else the first offered. */
const firstSpeed = (speeds: number[]): number => (speeds.includes(1) ? 1 : (speeds[0] ?? 1));

/** The still frame's time and state: init's state for a Sim without time. */
function stillFrame<S>(props: SimProps<S>, p: SimValues): Moving<S> {
	const time = stillTime(props);
	return { time, state: stateAt(props, hasTime(props) ? time : 0, p) };
}

/** What the clock and the paint share between frames, outside Preact's state. */
interface Live<S> extends Moving<S> {
	props: SimProps<S>;
	shown: Map<string, ShownParam>;
	values: SimValues;
	playing: boolean;
	speed: number;
	onScreen: boolean;
	raf: number;
	last: number;
	size: { w: number; h: number };
	spots: Spot[];
	/** The reader moved something since the last start: the still frame is then their arrangement. */
	touched: boolean;
	/** A time knob is held: the clock waits. */
	held: boolean;
	range: HTMLInputElement | null;
	/** The knob in the reader's hands (pointed at, held or focused), whose rail the figure shows; -1 for none. */
	active: number;
	orbit?: Orbit;
	still?: { values: SimValues; frame: Moving<S> };
	recorder?: Recorder;
	/** What the paint writes in a lab's panel: its readouts' list and its trace's Stage. */
	lab: LabParts;
}

/**
 * The time and state drawn: the still frame's when the view asks for it (made once per set of values), unless the reader has
 * arranged the running one, else the running one (a closed form's again at its time, so a paused Sim follows its params).
 */
function drawn<S>(sim: Live<S>, still: boolean): Moving<S> {
	if (still && !sim.touched) {
		if (sim.still?.values !== sim.values) {
			sim.still = { values: sim.values, frame: stillFrame(sim.props, sim.values) };
		}
		return sim.still.frame;
	}
	if (sim.props.at) {
		sim.state = sim.props.at(sim.time, sim.values);
	}
	return sim;
}

/** One paint: the drawing, the readout written in place and the knobs moved to their points (rendered again when they change). */
function drawFrame<S>(
	sim: Live<S>,
	view: StageView,
	out: HTMLElement | null,
	knobs: {
		buttons: HTMLButtonElement[];
		shown: Spot[] | null;
		set: (spots: Spot[]) => void;
		knobbed: (controls: ReturnType<typeof knobbedOf>) => void;
	},
) {
	sim.size = { w: view.w, h: view.h };
	const frame = drawn(sim, view.still);
	if (sim.range) {
		sim.range.valueAsNumber = frame.time;
	}
	const authored = view.still && !sim.touched;
	const camera = sim.orbit && (view.still ? sim.props.orbit : sim.orbit.camera);
	const seen: SimView = {
		...view,
		inset: insetOf(sim.props),
		...(camera && { camera, authored: sim.props.orbit }),
	};
	// The rail of the knob in the reader's hands: what it shows is the reader's doing, so reduced motion keeps it too.
	const guide = sim.spots[sim.active];
	if (guide) {
		railGuide(view, guide);
	}
	sim.props.draw(seen, frame.state, sim.values);
	const readout = sim.props.readout?.(frame.state, sim.values);
	const shownIn = sim.lab.list ?? out;
	if (readout !== undefined && shownIn) {
		showReadout(shownIn, readout);
	}
	if (sim.recorder) {
		// After a seek, rebuild the visible window just as for a still frame mid-run.
		const fill = authored || (!!sim.range && !sim.recorder.count);
		recordTrace(sim.recorder, sim.props, frame, sim.values, fill);
	}
	const handles = sim.props.handles?.(frame.state, sim.values, seen) ?? [];
	needsDrag(sim.props.id, handles, sim.props.drag);
	sim.spots = spotsOf(
		{ sim: sim.props.id, ...sim, time: frame.time, duration: sim.props.duration },
		handles,
	);
	sim.spots.forEach((spot, i) => {
		placeKnob(knobs.buttons[i], spot);
	});
	if (knobsChanged(sim.spots, knobs.shown)) {
		knobs.set(sim.spots);
		knobs.knobbed(knobbedOf(handles));
	}
	sim.lab.trace?.paint();
}

/**
 * The clock: a frame advances the time since the last one (times rate and speed) and paints, while the sim plays, its figure is
 * on screen, the tab is shown and no time knob is held, and while a released orbit still spins; otherwise the frame paints and
 * the clock stops until kick().
 */
function useClock<S>(
	sim: Live<S>,
	stage: { current: StageHandle | null },
	figure: { current: HTMLElement | null },
) {
	const running = () =>
		hasTime(sim.props) && sim.playing && sim.onScreen && !document.hidden && !sim.held;
	const frame = (now: number) => {
		sim.raf = 0;
		const run = running();
		if (run && sim.last) {
			const dt = Math.min((now - sim.last) / 1000, MAX_FRAME_S) * (sim.props.rate ?? 1) * sim.speed;
			tick(sim.props, sim, dt, sim.values);
		}
		sim.last = run ? now : 0;
		const spinning = !!sim.orbit && orbitSpin(sim.orbit, now, reducedMotion());
		stage.current?.paint();
		if (run || spinning) {
			sim.raf = requestAnimationFrame(frame);
		}
	};
	const kick = () => {
		if (!sim.raf) {
			sim.raf = requestAnimationFrame(frame);
		}
	};
	useEffect(() => {
		const seen = new IntersectionObserver(([entry]) => {
			sim.onScreen = entry?.isIntersecting ?? true;
			kick();
		});
		if (figure.current) {
			seen.observe(figure.current);
		}
		document.addEventListener("visibilitychange", kick);
		return () => {
			cancelAnimationFrame(sim.raf);
			sim.raf = 0;
			seen.disconnect();
			document.removeEventListener("visibilitychange", kick);
		};
	}, []);
	/** Starts again where it opens: at the still frame's time. */
	const restart = () => {
		Object.assign(sim, stillFrame(sim.props, sim.values));
		if (sim.recorder && sim.range) {
			clearTrace(sim.recorder);
		}
		kick();
	};
	/** New values: without time the state is init's of them again (the figure follows each change); with time, those in
	    restartOn start it again and the others apply from the next frame. */
	const follow = (values: SimValues) => {
		const old = sim.values;
		sim.values = values;
		if (!hasTime(sim.props) || sim.props.restartOn?.some((key) => old[key] !== values[key])) {
			restart();
		} else if (sim.range && sim.recorder && !sim.playing) {
			// A paused parameter edit is a new run at the selected time, not another sample at that time.
			clearTrace(sim.recorder);
		}
		kick();
	};
	return { kick, restart, follow };
}

/**
 * A knob's drag or key applied: a param's new value (its rail's nearest, or a key's step), a new time, or the Sim's drag for a
 * free knob and a param knob placed off a rail.
 */
function moveKnob<S>(
	sim: Live<S>,
	spot: Spot,
	asked: KnobAct,
	setValues: (update: (old: SimValues) => SimValues) => void,
) {
	const name = spot.name;
	const dragged = "to" in asked || "by" in asked;
	if (spot.kind === "time") {
		sim.time = scrubTime(asked, spot, sim.time, sim.props.duration ?? 1);
		sim.state = stateAt(sim.props, sim.time, sim.values);
	} else if (spot.kind === "param" && !(dragged && !spot.rail)) {
		const index = paramIndex(asked, spot);
		const param = sim.shown.get(name);
		if (index !== undefined && param) {
			setValues((old) => pickIndex(old, param, index));
		}
	} else {
		const to = freeTarget(asked, spot, sim.size);
		const asks = to && sim.props.drag?.(sim.state, name, to, sim.values);
		if (asks) {
			setValues((old) => nearestValues(old, sim.shown, asks));
		}
	}
}

/** The reader's hands on the figure: knobs, the canvas's drags (orbit or pointer) and the orbit's keys. */
function useHands<S>(
	sim: Live<S>,
	setValues: (update: (old: SimValues) => SimValues) => void,
	kick: () => void,
	paint: () => void,
	touch: () => void,
) {
	const pointer = (at: SimPointer) => {
		if (at.kind === "down") {
			touch();
		}
		if (sim.orbit) {
			const redraw = orbitPointer(sim.orbit, at, performance.now());
			kick();
			return redraw;
		}
		return sim.props.pointer?.(sim.state, at, sim.values);
	};
	const act = (i: number, asked: KnobAct) => {
		const spot = sim.spots[i];
		if (!spot) {
			return;
		}
		if ("hover" in asked) {
			sim.active = nextActive(sim.active, i, asked.hover);
			paint();
			return;
		}
		if ("grab" in asked || "drop" in asked) {
			// A time knob, or a param knob whose change starts the Sim again, holds the clock: let go, it runs from there.
			const restarts = !!sim.props.restartOn?.includes(spot.name);
			sim.held = "grab" in asked && (spot.kind === "time" || (spot.kind === "param" && restarts));
			if ("grab" in asked) {
				touch();
			}
			kick();
			return;
		}
		moveKnob(sim, spot, asked, setValues);
		paint();
	};
	const orbitKeys = (event: KeyboardEvent) => {
		if (
			sim.orbit &&
			sim.props.orbit &&
			orbitKey(sim.orbit, event.key, event.shiftKey, sim.props.orbit)
		) {
			event.preventDefault();
			touch();
			paint();
		}
	};
	return { pointer, act, orbitKeys };
}

/** The Sim's live parts, made once and kept across renders: the clock's and the paint's shared state. */
function useLive<S>(props: SimProps<S>, values: SimValues, playing: boolean, speed: number) {
	const live = useRef<Live<S> | null>(null);
	live.current ??= {
		...{ props, shown: new Map(), values, playing, speed, onScreen: true, raf: 0, last: 0 },
		...{
			...stillFrame(props, values),
			size: { w: 0, h: 0 },
			spots: [],
			lab: { list: null, trace: null },
		},
		...{
			touched: false,
			held: false,
			range: null,
			active: -1,
			...(props.orbit && { orbit: orbitStart(props.orbit) }),
		},
	};
	if (props.lab && props.trace && !live.current.recorder) {
		const keys = traceKeys(props.trace(live.current.state, values));
		live.current.recorder = recorder(keys, props.traceWindow ?? 10);
	}
	return Object.assign(live.current, { props, playing, speed });
}

/**
 * What lies over the canvas: in the top left corner the readout and, for a Sim without time, its Reset once there is something
 * to put back (beside the number it changes, not alone in another corner); the knobs; the orbit's keyboard button.
 */
function Overlays<S>({
	props,
	firstReadout,
	readoutEl,
	spots,
	buttons,
	hands,
	reset,
}: {
	props: SimProps<S>;
	/** The readout as pack writes it: the corner shows it unless a lab lists it in its panel. */
	firstReadout: SimReadout | undefined;
	readoutEl: { current: HTMLDivElement | null };
	spots: Spot[];
	buttons: { current: HTMLButtonElement[] };
	hands: ReturnType<typeof useHands<S>>;
	reset: (() => void) | undefined;
}) {
	const { corner } = splitReadout(firstReadout, props.lab);
	return (
		<>
			{(corner !== undefined || reset) && (
				<div class="sim-corner">
					{corner !== undefined && <Readout elRef={readoutEl}>{corner}</Readout>}
					{reset && <Transport compact reset={{ onClick: reset }} />}
				</div>
			)}
			{props.handles && <Knobs spots={spots} buttons={buttons} act={hands.act} />}
			{props.orbit && (
				<button
					type="button"
					class="sim-orbit"
					aria-label={leafText("rotate")}
					onKeyDown={hands.orbitKeys}
				/>
			)}
		</>
	);
}

/** The controls already on the canvas at the still frame. */
const firstKnobbed = <S,>(props: SimProps<S>, values: SimValues) =>
	props.handles
		? nominalKnobbed({ ...props, handles: props.handles }, stillFrame(props, values).state, values)
		: knobbedOf([]);

/** A closed form can seek directly, including to the last frame. Only a running clock wraps the time. */
function timeRange<S>(
	sim: Live<S>,
	hasKnob: boolean,
	pause: () => void,
): TransportProps["scrubber"] {
	const { at, duration } = sim.props;
	if (!at || !duration || hasKnob) {
		return undefined;
	}
	return {
		min: 0,
		max: duration,
		step: "any",
		label: leafText("time"),
		value: sim.time,
		elRef: (el) => {
			sim.range = el;
		},
		onInput: (time) => {
			sim.playing = false;
			sim.time = time;
			if (sim.recorder) {
				clearTrace(sim.recorder);
			}
			pause();
		},
	};
}

/**
 * A Sim outside the lab: Play and Reset sit in the corner or share the scrubber's row under the canvas.
 */
function plainFigure<S>(f: {
	props: SimProps<S>;
	figure: { current: HTMLElement | null };
	stage: StageProps;
	player: TransportProps | undefined;
	overlays: ComponentChildren;
	controls: Omit<Parameters<typeof SimControls>[0], "id" | "speeds">;
}) {
	const { props, player } = f;
	const { id } = props;
	return (
		<figure ref={f.figure} class="fig wide sim" id={id} data-orbit={props.orbit ? "" : undefined}>
			<Stage {...f.stage}>
				{f.overlays}
				{player && !player.scrubber && <Transport compact {...player} />}
			</Stage>
			{player?.scrubber && <Transport {...player} />}
			<SimControls id={id} {...f.controls} speeds={player ? props.speeds : undefined} />
			{props.children && <figcaption>{props.children}</figcaption>}
		</figure>
	);
}

export function Sim<S>(props: SimProps<S>) {
	const { label, params = [], speeds, aspect = [2, 1.25] } = props;
	const shown = useMemo(() => shownParams(props), [params, props.maxDt, props.duration]);
	const [values, setValues] = useState(() => startValues(shown));
	const [playing, setPlaying] = useState(true);
	const [speed, setSpeed] = useState(() => firstSpeed(simSpeeds(speeds, props.lab) ?? [1]));
	// Whether the reader set it moving since the last start: reduced motion shows the still frame until then.
	const [moved, setMoved] = useState(false);
	const [spots, setSpots] = useState<Spot[] | null>(props.handles ? null : []);
	const [{ params: knobbed, time }, setKnobbed] = useState(() => firstKnobbed(props, values));
	const figure = useRef<HTMLElement>(null);
	const stage = useRef<StageHandle>(null);
	const readoutEl = useRef<HTMLDivElement>(null);
	const buttons = useRef<HTMLButtonElement[]>([]);
	const sim = useLive(props, values, playing, speed);
	sim.shown = new Map(shown.map((s) => [s.param.id, s]));
	const spotsShown = useRef(spots);
	spotsShown.current = spots;
	const timed = hasTime(props);
	// The readout as pack writes it (the still frame's); the paint writes it from then on, so Preact never re-renders it.
	const [firstReadout] = useState(() => props.readout?.(stillFrame(props, values).state, values));
	const { kick, restart, follow } = useClock(sim, stage, figure);
	const touch = () => {
		sim.touched = true;
		setMoved(true);
	};
	const hands = useHands(sim, setValues, kick, () => stage.current?.paint(), touch);
	const draw = (view: StageView) =>
		drawFrame(sim, view, readoutEl.current, {
			buttons: buttons.current,
			shown: spotsShown.current,
			set: setSpots,
			knobbed: setKnobbed,
		});

	useEffect(() => {
		if (reducedMotion() && timed) {
			setPlaying(false);
			sim.playing = false;
		}
		kick();
	}, []);
	// A running readout changes every frame: it is announced only while paused, so a screen reader is not flooded.
	useEffect(() => {
		readoutEl.current?.setAttribute("aria-live", playing && timed ? "off" : "polite");
		kick();
	}, [playing]);
	useEffect(kick, [speed]);
	useEffect(() => follow(values), [values]);

	const start = useMemo(() => startValues(shown), [shown]);
	const reset = () => {
		const held = reducedMotion() && !sim.playing;
		sim.touched = false;
		setMoved(timed && !held);
		// Without time there is nothing to replay: Reset puts back how it opened, params and camera too.
		if (!timed) {
			sim.values = start;
			setValues(start);
			if (props.orbit) {
				sim.orbit = orbitStart(props.orbit);
			}
		}
		restart();
	};
	const toggle = () => {
		setMoved(true);
		setPlaying((on) => !on);
	};
	// A Sim without time shows Reset only once the reader has changed something, as there is no clock to start again.
	const changed = moved || Object.keys(start).some((key) => values[key] !== start[key]);
	const scrubber = timeRange(sim, time, () => {
		touch();
		setPlaying(false);
		kick();
	});
	const overlays = (
		<Overlays
			{...{ props, firstReadout, readoutEl, spots: spots ?? [], buttons, hands }}
			reset={!props.lab && !timed && changed ? reset : undefined}
		/>
	);

	const onPointer = props.pointer || props.orbit ? { onPointer: hands.pointer } : {};
	const view = { label, draw, aspect, stageRef: stage, motion: moved, ...onPointer };
	const drawing = { figure, overlays, stage: view };
	if (props.lab) {
		const clock = { kick, restart, setValues, setPlaying, setMoved, timed, changed, playing };
		return labFigure({
			...drawing,
			sim,
			panel: { shown, knobbed, values, setValues, firstReadout },
			clock: { ...clock, toggle, reset, speed, setSpeed, scrubber },
		});
	}

	return plainFigure({
		...drawing,
		props,
		player: timed
			? { play: { playing, onToggle: toggle }, reset: { onClick: reset }, scrubber }
			: undefined,
		controls: { shown, knobbed, values, setValues, speed, setSpeed },
	});
}
