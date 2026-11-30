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
   Functions come from a "use client" module; p is the params by id. init, at, step and readout also run while pack renders
   (the readout at the still frame is in the file), so they must not touch window or document; draw, drag and pointer run only
   in the browser, and handles there too but for one call without view.ctx, to learn which params have knobs.
     at        (t, p) => state at simulation time t (your unit: seconds unless rate says otherwise): a closed form. Or init
               (p) => state and step (state, dt, p) => next state (change it in place or return a new one; steps of at most
               maxDt, default 1/60). Neither: no time, no Play, and
               Reset (how it opened, params too) once the reader changes something
     duration  one loop's simulation time: the clock wraps and a time knob scrubs it
     draw      (view, state, p): view { ctx, w, h, theme, still, camera } and a pen: line([[x, y], ...]), dot(x, y),
               label(text, x, y) (outlined in the page's tone, so it reads over lines), arrow(x0, y0, x1, y1), each with a
               style { color, fill (closes and fills a line), width, dash, alpha, r, size, weight, align, halo }; CSS pixels,
               colours as tokens ("--info": kit theme lists them; an unknown one warns) or CSS colours; theme.color(token)
               and theme.rgb(token) for ctx itself; still is the still frame (print, reduced motion); camera the orbit's, for kit scene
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
               over it. A rail shows while its knob is pointed at or held. Two knobs on one param need an id each (mirrored
               rails: either wire moves the pair). A param's knob replaces its control under the figure (control: true shows
               both); param and time knobs are sliders to the keyboard (arrows, Page, Home, End), free knobs move 8 px per arrow
     drag      (state, id, { x, y, w, h }, p) => params?: a free or placed knob (which needs it) dragged to (x, y), id its id or param:
                 export const probeDrag = (s: Probe, id: string, to: SimPoint) => { s.x = to.x; };       // moves the state
                 export const loadDrag = (_s: Line, _id: string, to: SimPoint) => ({ load: to.y / 40 }); // the nearest load
     orbit     { yaw, pitch, zoom? } in degrees: dragging the canvas turns view.camera (kit scene draws with it); this camera is
               the still frame. pointer ({ kind, x, y, w, h }) => redraw? takes the canvas's raw presses instead (one of the two)
   params    optional: sliders and switches under the figure, each { id, label, value? } and one of range: [min, max, step]
             (format: { digits, unit }), values: [...] and texts?: [...] (a list: a log scale, a few loads), or choice: ["A", "B"]
   still     the time it opens at (default 0), also the frame print and reduced motion show until Play: pick the moment that tells
             the story. Once the reader drags something, the still frame is their arrangement
   aspect    width / height of the canvas (default 2), or [desktop, phone] (default [2, 1.25]); a box taller than about two
             thirds of the screen is narrowed instead, so the figure and its controls stay in sight
   rate      simulation time per second (default 1); speeds={[0.5, 1, 2]} adds a speed switch; restartOn ids of params that start
             it again. Children (Markdown between the tags) are its caption.
   Params are kept across reloads (kit keep), a knob's too; check: set:#swing-len=1.5 sets one (its knob follows),
   click:'#swing [data-play]' plays.
   Props are JSON (no Infinity: use a large stand-in your module treats as unbounded). Without scripts the canvas is empty. */
"use client";
import type { ComponentChildren } from "preact";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { Choice } from "./leaves/choice.tsx";
import { leafText } from "./leaves/labels.ts";
import { Readout } from "./leaves/readout.tsx";
import {
	reducedMotion,
	Stage,
	type StageHandle,
	type StagePointer,
	type StageView,
} from "./leaves/stage.tsx";
import { speedText, Transport } from "./leaves/transport.tsx";
import {
	along,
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
	knobbedOf,
	needsDrag,
	nominalKnobbed,
	paramIndex,
	scrubTime,
	spotsOf,
} from "./parts/sim-knobs.ts";
import {
	nearestValues,
	ParamControl,
	pickIndex,
	type ShownParam,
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
import type { Camera } from "./scene.ts";

export type { Rail, SimHandle, Tone } from "./parts/knobs.tsx";
export type { SimParam, SimValues } from "./parts/sim-params.tsx";
/** What draw gets: Stage's view, and the orbit's camera when the Sim has one. */
export type SimView = StageView & { camera?: Camera };
export type SimPointer = StagePointer;
/** Where a knob was dragged to, in the canvas's CSS pixels, and the canvas's size. */
export type SimPoint = { x: number; y: number; w: number; h: number };

export interface SimProps<S> extends SimTime<S> {
	id: string;
	label: string;
	params?: SimParam[];
	draw: (view: SimView, state: S, p: SimValues) => void;
	readout?: (state: S, p: SimValues) => string;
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
	children?: ComponentChildren;
}

/** The longest frame the clock counts: a stalled tab resumes where it was, not with one huge step. */
const MAX_FRAME_S = 1 / 20;

/** The params as their controls show them, once the props are ones the clock can run; else pack's error. */
function shownParams<S>(props: SimProps<S>): ShownParam[] {
	const problem = timeProblem(props);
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
	/** The knob in the reader's hands (pointed at, held or focused), whose rail the figure shows; -1 for none. */
	active: number;
	orbit?: Orbit;
	still?: { values: SimValues; frame: Moving<S> };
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

/** The most values a rail marks with a tick each: more read as a solid line. */
const MAX_TICKS = 13;

/**
 * The path a knob in the reader's hands moves along, drawn under the figure while it is: its rail, a faint line in the knob's
 * tone, with a tick at each value a short list offers.
 */
function railGuide(view: StageView, spot: Spot) {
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

/** One paint: the drawing, the readout written in place and the knobs moved to their points (rendered again when they change). */
function drawFrame<S>(
	sim: Live<S>,
	view: StageView,
	out: HTMLElement | null,
	knobs: {
		buttons: HTMLButtonElement[];
		shown: Spot[];
		set: (spots: Spot[]) => void;
		knobbed: (params: string) => void;
	},
) {
	sim.size = { w: view.w, h: view.h };
	const frame = drawn(sim, view.still);
	const authored = view.still && !sim.touched;
	const camera = sim.orbit && (authored ? sim.props.orbit : sim.orbit.camera);
	const seen: SimView = { ...view, ...(camera && { camera }) };
	// The rail of the knob in the reader's hands: what it shows is the reader's doing, so reduced motion keeps it too.
	const guide = sim.spots[sim.active];
	if (guide) {
		railGuide(view, guide);
	}
	sim.props.draw(seen, frame.state, sim.values);
	const text = sim.props.readout?.(frame.state, sim.values);
	if (text !== undefined && out && out.textContent !== text) {
		out.textContent = text;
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
		knobs.knobbed(knobbedOf(sim.spots));
	}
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
		kick();
	};
	return { kick, restart };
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

/** Knob `i` came into the reader's hands (pointed at, held or focused) or left them: the figure shows the active one's rail. */
function hover<S>(sim: Live<S>, i: number, on: boolean) {
	if (on) {
		sim.active = i;
	} else if (sim.active === i) {
		sim.active = -1;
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
			hover(sim, i, asked.hover);
			paint();
			return;
		}
		if ("grab" in asked || "drop" in asked) {
			sim.held = "grab" in asked && spot.kind === "time";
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

/**
 * The params' controls under the figure, and the speed switch when the Sim offers speeds. A param a knob drags keeps its control
 * hidden (keep restores it, check's set: moves it, and the knob follows), unless it asks for `control`.
 */
function SimControls({
	id,
	shown,
	knobbed,
	values,
	setValues,
	speeds,
	speed,
	setSpeed,
}: {
	id: string;
	shown: ShownParam[];
	knobbed: string;
	values: SimValues;
	setValues: (update: (old: SimValues) => SimValues) => void;
	speeds: number[] | undefined;
	speed: number;
	setSpeed: (speed: number) => void;
}) {
	const dragged = new Set(knobbed.split(" "));
	const hide = (s: ShownParam) => dragged.has(s.param.id) && !s.param.control;
	const control = (param: ShownParam) => (
		<ParamControl sim={id} shown={param} value={values[param.param.id] ?? 0} set={setValues} />
	);
	const open = shown.filter((s) => !hide(s));
	const kept = shown.filter(hide);
	return (
		<>
			{(open.length > 0 || speeds) && (
				<div class="controls">
					{open.map(control)}
					{speeds && (
						<Choice
							id={`${id}-speed`}
							label={leafText("speed")}
							texts={speeds.map(speedText)}
							value={Math.max(0, speeds.indexOf(speed))}
							onChange={(i) => setSpeed(speeds[i] ?? 1)}
						/>
					)}
				</div>
			)}
			{kept.length > 0 && <div hidden>{kept.map(control)}</div>}
		</>
	);
}

/** The Sim's live parts, made once and kept across renders: the clock's and the paint's shared state. */
function useLive<S>(props: SimProps<S>, values: SimValues, playing: boolean, speed: number) {
	const live = useRef<Live<S> | null>(null);
	live.current ??= {
		...{ props, shown: new Map(), values, playing, speed, onScreen: true, raf: 0, last: 0 },
		...{ ...stillFrame(props, values), size: { w: 0, h: 0 }, spots: [] },
		...{
			touched: false,
			held: false,
			active: -1,
			...(props.orbit && { orbit: orbitStart(props.orbit) }),
		},
	};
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
	firstReadout: string | undefined;
	readoutEl: { current: HTMLDivElement | null };
	spots: Spot[];
	buttons: { current: HTMLButtonElement[] };
	hands: ReturnType<typeof useHands<S>>;
	reset: (() => void) | undefined;
}) {
	return (
		<>
			{(props.readout || reset) && (
				<div class="sim-corner">
					{props.readout && <Readout elRef={readoutEl}>{firstReadout}</Readout>}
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

export function Sim<S>(props: SimProps<S>) {
	const { id, label, params = [], speeds, aspect = [2, 1.25] } = props;
	const shown = useMemo(() => shownParams(props), [params, props.maxDt, props.duration]);
	const [values, setValues] = useState(() => startValues(shown));
	const [playing, setPlaying] = useState(true);
	const [speed, setSpeed] = useState(() => firstSpeed(speeds ?? [1]));
	// Whether the reader set it moving since the last start: reduced motion shows the still frame until then.
	const [moved, setMoved] = useState(false);
	const [spots, setSpots] = useState<Spot[]>([]);
	const [knobbed, setKnobbed] = useState(() =>
		props.handles
			? nominalKnobbed(
					{ ...props, handles: props.handles },
					stillFrame(props, values).state,
					values,
				)
			: "",
	);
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
	const { kick, restart } = useClock(sim, stage, figure);
	const paint = () => stage.current?.paint();
	const touch = () => {
		sim.touched = true;
		setMoved(true);
	};
	const hands = useHands(sim, setValues, kick, paint, touch);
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
	// New values: those in restartOn start again, the others apply from the next frame.
	useEffect(() => {
		const old = sim.values;
		sim.values = values;
		if (props.restartOn?.some((key) => old[key] !== values[key])) {
			restart();
		}
		kick();
	}, [values]);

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
	const canvasDrags = props.pointer || props.orbit;
	// A Sim without time shows Reset only once the reader has changed something, as there is no clock to start again.
	const changed = moved || Object.keys(start).some((key) => values[key] !== start[key]);

	return (
		<figure ref={figure} class="fig wide sim" id={id} data-orbit={props.orbit ? "" : undefined}>
			<Stage
				{...{ label, draw, aspect, stageRef: stage }}
				motion={moved}
				{...(canvasDrags && { onPointer: hands.pointer })}
			>
				<Overlays
					{...{ props, firstReadout, readoutEl, spots, buttons, hands }}
					reset={!timed && changed ? reset : undefined}
				/>
				{timed && (
					<Transport compact play={{ playing, onToggle: toggle }} reset={{ onClick: reset }} />
				)}
			</Stage>
			<SimControls
				{...{ id, shown, knobbed, values, setValues, speed, setSpeed }}
				speeds={timed ? speeds : undefined}
			/>
			{props.children && <figcaption>{props.children}</figcaption>}
		</figure>
	);
}
