/* Sim: a live canvas simulation from your step and draw functions: Play, speeds, Reset, parameters, a readout.
   <Sim id="line" label="Voltage along the line" params={[{ id: "load", label: "Load", values: LOADS, texts: LOAD_TEXTS, value: 0 }]}
     init={lineInit} step={lineStep} draw={lineDraw} readout={lineReadout} still={1.5} />
   The functions come from a module whose first line is "use client" (they run in the browser); p is the parameters by id:
     init      (p) => state, the start
     step      (state, dt, p) => state: advance by dt of simulation time; change state in place (return nothing) or return a new one.
               A frame's time is split into steps of at most maxDt (default 1/60)
     draw      (view, state, p) => void: view is kit Stage's { ctx, w, h, theme, still }: draw in CSS pixels with theme.color("--ink")
               and theme.rgb("--accent") so light, dark and the page's colours follow; still is true for the still frame
     readout   (state, p) => text: the figure's key number over it (Γ = −0.33), announced while paused
     pointer   (state, { kind: "down" | "move" | "up", x, y, w, h }, p) => redraw?: the pointer in CSS pixels; return true to
               redraw while paused. Touch drags then move things instead of scrolling the page, so give it only to a sim the reader
               moves things in
     handles   (state, p, { w, h }) => [{ x, y, label }]: what pointer can move, as points in CSS pixels named for screen readers.
               Each is a focusable button over the canvas: arrow keys drag it by 8 px (Shift: 32), Enter or Space clicks it, as
               pointer down, move and up at its point would; Tab reaches each
   params    sliders and switches, each { id, label, value } (the value it starts at) and one of:
     range: [min, max, step]                  a slider; format { digits, unit } writes its value (2.0 kΩ)
     values: [0, 0.5, 1e9], texts: [...]     a slider over a list of numbers (a log scale, a few loads), each shown as its text
     choice: ["Pulse", "Step"]               a segmented switch; p gets the index, or values[i] when values is given
   rate      simulation time per second at 1× (default 1); speeds the rates offered (default [0.25, 1, 2])
   still     the simulation time of the still frame (default 0), shown in print and, under reduced motion, until the reader presses
             Play: give it the moment that tells the story (the reflection on its way back). Once the reader has moved something
             with pointer, the still frame is their arrangement, drawn still
   restartOn the ids of params whose change starts the simulation again (a new R restarts the charging curve)
   height    the canvas's height, a CSS length; children (Markdown between the tags) go under the canvas as its caption
   The clock runs only while the canvas is on screen and the tab is shown, and Reset starts again. Params keep their values
   across reloads (kit keep); in check, set:#line-load=3 moves a slider (the input is id-paramId) and click:#line-speed-2 sets 2×.
   Props are JSON, which has no Infinity or NaN: an unbounded value (an open load) is a large finite stand-in the client module
   treats as unbounded (const OPEN = 1e9), or an index into a list it holds. Without scripts the canvas stays empty: say in the
   text what the still frame shows. */
"use client";
import type { ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { Choice } from "./leaves/choice.tsx";
import { leafText } from "./leaves/labels.ts";
import { Readout } from "./leaves/readout.tsx";
import { Slider } from "./leaves/slider.tsx";
import {
	reducedMotion,
	Stage,
	type StageHandle,
	type StagePointer,
	type StageView,
} from "./leaves/stage.tsx";
import { speedText, Transport } from "./leaves/transport.tsx";

/** A parameter: a slider over a range or a list of numbers, or a switch between a few choices. */
export type SimParam = { id: string; label: string; value?: number } & (
	| { range: [number, number, number]; format?: { digits?: number; unit?: string } }
	| { values: number[]; texts: string[] }
	| { choice: string[]; values?: number[] }
);
/** The parameters' values by id, as step, draw and the other functions get them. */
export type SimValues = Record<string, number>;
export type SimView = StageView;
export type SimPointer = StagePointer;
/** A point pointer can move, in CSS pixels, with its accessible name. */
export type SimHandleSpot = { x: number; y: number; label: string };

export interface SimProps<S> {
	id: string;
	label: string;
	params?: SimParam[];
	init: (p: SimValues) => S;
	step: (state: S, dt: number, p: SimValues) => S | undefined;
	draw: (view: SimView, state: S, p: SimValues) => void;
	readout?: (state: S, p: SimValues) => string;
	pointer?: (state: S, pointer: SimPointer, p: SimValues) => boolean | undefined;
	handles?: (state: S, p: SimValues, size: { w: number; h: number }) => SimHandleSpot[];
	rate?: number;
	maxDt?: number;
	still?: number;
	restartOn?: string[];
	speeds?: number[];
	height?: string;
	children?: ComponentChildren;
}

/** The longest frame the clock counts: a stalled tab resumes where it was, not with one huge step. */
const MAX_FRAME_S = 1 / 20;
/** How far an arrow key drags a handle, in CSS pixels; Shift multiplies it by 4. */
const KEY_STEP = 8;
const ARROWS: Record<string, [number, number]> = {
	ArrowLeft: [-1, 0],
	ArrowRight: [1, 0],
	ArrowUp: [0, -1],
	ArrowDown: [0, 1],
};

/** The values params start at: value, else a range's min, a list's first value or the first choice. */
function startValues(params: SimParam[]): SimValues {
	return Object.fromEntries(params.map((p) => [p.id, p.value ?? valueAt(p, 0)]));
}

/** The value of a list or choice param at index `i`, or a range's min. */
function valueAt(p: SimParam, i: number): number {
	if ("range" in p) {
		return p.range[0];
	}
	return p.values?.[i] ?? i;
}

/** What a slider over a range shows for `value`. */
function rangeText(format: { digits?: number; unit?: string } | undefined, value: number) {
	const text = value.toFixed(format?.digits ?? 0);
	return format?.unit ? `${text} ${format.unit}` : text;
}

/** Advances `state` by `dt` in steps of at most `maxDt`. */
function advance<S>(props: SimProps<S>, state: S, dt: number, p: SimValues): S {
	const maxDt = props.maxDt ?? 1 / 60;
	let left = dt;
	let s = state;
	while (left > 1e-9) {
		const d = Math.min(left, maxDt);
		s = props.step(s, d, p) ?? s;
		left -= d;
	}
	return s;
}

/** The state of the still frame: init, advanced to the still time. */
const stillState = <S,>(props: SimProps<S>, p: SimValues): S =>
	advance(props, props.init(p), props.still ?? 0, p);

/** One param's control: a Slider over its range or list, or a Choice. */
function ParamControl({
	sim,
	p,
	value,
	set,
}: {
	sim: string;
	p: SimParam;
	value: number;
	set: (update: (old: SimValues) => SimValues) => void;
}) {
	const id = `${sim}-${p.id}`;
	const onValue = (v: number) => set((old) => ({ ...old, [p.id]: v }));
	if ("range" in p) {
		const [min, max, step] = p.range;
		return (
			<Slider
				{...{ id, label: p.label, min, max, step, value }}
				text={rangeText(p.format, value)}
				onInput={onValue}
			/>
		);
	}
	const index = Math.max(0, p.values ? p.values.indexOf(value) : value);
	if ("choice" in p) {
		return (
			<Choice
				{...{ id, label: p.label, texts: p.choice, value: index }}
				onChange={(i) => onValue(valueAt(p, i))}
			/>
		);
	}
	return (
		<Slider
			{...{ id, label: p.label, min: 0, max: p.values.length - 1, step: 1, value: index }}
			text={p.texts[index] ?? String(value)}
			onInput={(i) => onValue(valueAt(p, i))}
		/>
	);
}

/** The rate switch in the Transport row: ¼×, 1×, 2×, its radios id-0, id-1, ... */
function Speeds({
	id,
	rates,
	rate,
	set,
}: {
	id: string;
	rates: number[];
	rate: number;
	set: (rate: number) => void;
}) {
	return (
		<Choice
			bare
			id={id}
			label={leafText("speed")}
			texts={rates.map(speedText)}
			value={Math.max(0, rates.indexOf(rate))}
			onChange={(i) => set(rates[i] ?? 1)}
		/>
	);
}

/** What the clock and the paint share between frames, outside Preact's state. */
interface Live<S> {
	props: SimProps<S>;
	state: S;
	values: SimValues;
	playing: boolean;
	speed: number;
	onScreen: boolean;
	raf: number;
	last: number;
	size: { w: number; h: number };
	spots: SimHandleSpot[];
	/** The reader moved something with the pointer or a handle since the last start: the still frame is then their arrangement. */
	touched: boolean;
	still?: { values: SimValues; state: S };
}

/**
 * The state drawn: the still frame's when the view asks for it (made once per set of values), unless the reader has arranged the
 * running one, else the running one.
 */
function drawnState<S>(sim: Live<S>, still: boolean): S {
	if (!still || sim.touched) {
		return sim.state;
	}
	if (sim.still?.values !== sim.values) {
		sim.still = { values: sim.values, state: stillState(sim.props, sim.values) };
	}
	return sim.still.state;
}

/** Moves the handle buttons to their points; true when the handles' count or names changed, so they must render again. */
function placeHandles(
	buttons: HTMLButtonElement[],
	spots: SimHandleSpot[],
	shown: SimHandleSpot[],
) {
	spots.forEach((spot, i) => {
		const button = buttons[i];
		if (button) {
			button.style.left = `${spot.x}px`;
			button.style.top = `${spot.y}px`;
		}
	});
	return spots.length !== shown.length || spots.some((spot, i) => spot.label !== shown[i]?.label);
}

/**
 * The clock: a frame advances the state by the time since the last one (times rate and speed) and paints, while the sim plays,
 * its figure is on screen and the tab is shown; otherwise the frame paints and the clock stops until kick().
 */
function useClock<S>(
	sim: Live<S>,
	stage: { current: StageHandle | null },
	figure: { current: HTMLElement | null },
) {
	const running = () => sim.playing && sim.onScreen && !document.hidden;
	const frame = (now: number) => {
		sim.raf = 0;
		const run = running();
		if (run && sim.last) {
			const dt = Math.min((now - sim.last) / 1000, MAX_FRAME_S) * (sim.props.rate ?? 1) * sim.speed;
			sim.state = advance(sim.props, sim.state, dt, sim.values);
		}
		sim.last = run ? now : 0;
		stage.current?.paint();
		if (run) {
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
	/** Starts again: at the still frame when `held` (reduced motion, not playing), else at init. */
	const restart = (held: boolean) => {
		sim.state = held ? stillState(sim.props, sim.values) : sim.props.init(sim.values);
		kick();
	};
	return { kick, restart };
}

/** The handles over the canvas: a button per spot, moved by placeHandles; keys and clicks go to `act`. */
function Handles({
	spots,
	buttons,
	act,
}: {
	spots: SimHandleSpot[];
	buttons: { current: HTMLButtonElement[] };
	act: (i: number, arrow?: [number, number]) => void;
}) {
	return (
		<>
			{spots.map((spot, i) => (
				<button
					type="button"
					class="sim-handle"
					aria-label={spot.label}
					style={`left:${spot.x}px;top:${spot.y}px`}
					ref={(el) => {
						if (el) {
							buttons.current[i] = el;
						}
					}}
					onKeyDown={(event) => {
						const arrow = ARROWS[event.key];
						if (arrow) {
							event.preventDefault();
							act(i, event.shiftKey ? [arrow[0] * 4, arrow[1] * 4] : arrow);
						}
					}}
					onClick={() => act(i)}
				/>
			))}
		</>
	);
}

/** Hands `sim`'s pointer a gesture at handle `i`: a press in place, or a drag by `arrow` key steps, kept inside the canvas. */
function handleGesture<S>(sim: Live<S>, i: number, arrow?: [number, number]): boolean {
	const spot = sim.spots[i];
	const pointer = sim.props.pointer;
	if (!(spot && pointer)) {
		return false;
	}
	const { w, h } = sim.size;
	const to = arrow && {
		x: Math.min(w, Math.max(0, spot.x + arrow[0] * KEY_STEP)),
		y: Math.min(h, Math.max(0, spot.y + arrow[1] * KEY_STEP)),
	};
	pointer(sim.state, { kind: "down", x: spot.x, y: spot.y, w, h }, sim.values);
	if (to) {
		pointer(sim.state, { kind: "move", ...to, w, h }, sim.values);
	}
	pointer(sim.state, { kind: "up", ...(to ?? spot), w, h }, sim.values);
	return true;
}

/** One paint: the drawing, the readout written in place and the handles moved to their points (rendered again when they change). */
function drawFrame<S>(
	sim: Live<S>,
	view: SimView,
	out: HTMLElement | null,
	buttons: HTMLButtonElement[],
	shown: SimHandleSpot[],
	setSpots: (spots: SimHandleSpot[]) => void,
) {
	const s = drawnState(sim, view.still);
	sim.size = { w: view.w, h: view.h };
	sim.props.draw(view, s, sim.values);
	const text = sim.props.readout?.(s, sim.values);
	if (text !== undefined && out && out.textContent !== text) {
		out.textContent = text;
	}
	sim.spots = sim.props.handles?.(s, sim.values, sim.size) ?? [];
	if (placeHandles(buttons, sim.spots, shown)) {
		setSpots(sim.spots);
	}
}

export function Sim<S>(props: SimProps<S>) {
	const { id, label, params = [], speeds = [0.25, 1, 2], height } = props;
	const [values, setValues] = useState(() => startValues(params));
	const [playing, setPlaying] = useState(true);
	const [speed, setSpeed] = useState(1);
	// Whether the reader set it moving since the last start: reduced motion shows the still frame until then.
	const [moved, setMoved] = useState(false);
	const [spots, setSpots] = useState<SimHandleSpot[]>([]);
	const figure = useRef<HTMLElement>(null);
	const stage = useRef<StageHandle>(null);
	const readoutEl = useRef<HTMLDivElement>(null);
	const buttons = useRef<HTMLButtonElement[]>([]);
	const live = useRef<Live<S> | null>(null);
	live.current ??= {
		...{ props, state: props.init(values), values, playing, speed, onScreen: true },
		...{ raf: 0, last: 0, size: { w: 0, h: 0 }, spots: [], touched: false },
	};
	const sim = live.current;
	Object.assign(sim, { props, playing, speed });
	const shown = useRef(spots);
	shown.current = spots;
	// The readout as pack writes it (the still frame's); the paint writes it from then on, so Preact never re-renders it.
	const [firstReadout] = useState(() => props.readout?.(stillState(props, values), values));
	const { kick, restart } = useClock(sim, stage, figure);

	const draw = (view: SimView) =>
		drawFrame(sim, view, readoutEl.current, buttons.current, shown.current, setSpots);

	useEffect(() => {
		if (reducedMotion()) {
			setPlaying(false);
			sim.playing = false;
			restart(true);
		}
		kick();
	}, []);
	// A running readout changes every frame: it is announced only while paused, so a screen reader is not flooded.
	useEffect(() => {
		readoutEl.current?.setAttribute("aria-live", playing ? "off" : "polite");
		kick();
	}, [playing]);
	useEffect(kick, [speed]);
	// New values: those in restartOn start again, the others apply from the next frame.
	useEffect(() => {
		const old = sim.values;
		sim.values = values;
		if (props.restartOn?.some((key) => old[key] !== values[key])) {
			restart(reducedMotion() && !sim.playing);
		}
		kick();
	}, [values]);

	const pointer = (at: SimPointer) => {
		if (at.kind === "down") {
			sim.touched = true;
			setMoved(true);
		}
		return props.pointer?.(sim.state, at, sim.values);
	};
	const act = (i: number, arrow?: [number, number]) => {
		if (handleGesture(sim, i, arrow)) {
			sim.touched = true;
			setMoved(true);
			stage.current?.paint();
		}
	};
	const reset = () => {
		const held = reducedMotion() && !sim.playing;
		sim.touched = false;
		setMoved(!held);
		restart(held);
	};
	const toggle = () => {
		setMoved(true);
		setPlaying((on) => !on);
	};

	return (
		<figure ref={figure} class="fig wide sim" id={id}>
			<Transport
				play={{ playing, onToggle: toggle }}
				speeds={<Speeds id={`${id}-speed`} rates={speeds} rate={speed} set={setSpeed} />}
				reset={{ onClick: reset }}
			/>
			{params.length > 0 && (
				<div class="controls">
					{params.map((p) => (
						<ParamControl sim={id} p={p} value={values[p.id] ?? valueAt(p, 0)} set={setValues} />
					))}
				</div>
			)}
			{props.readout && <Readout elRef={readoutEl}>{firstReadout}</Readout>}
			<Stage
				label={label}
				draw={draw}
				motion={moved}
				stageRef={stage}
				{...(height && { height })}
				{...(props.pointer && { onPointer: pointer })}
			>
				{props.handles && <Handles spots={spots} buttons={buttons} act={act} />}
			</Stage>
			{props.children}
		</figure>
	);
}
