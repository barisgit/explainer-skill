/* Sim's handles: a button.knob over the canvas per handle, moved to its point at every paint. A free knob is dragged anywhere and
   moved by the arrow keys; a param's knob (on a rail, or placed by the page and dragged through its drag) and a time knob are
   role=sliders. A knob with r stands for a part the page draws (a wire, a charge): it draws no disc of its own, only the states
   round that part, so the part itself is what the reader takes. */
import { useState } from "preact/hooks";

/** A straight rail from (x0, y0) to (x1, y1), in CSS pixels: its start is the lowest value, its end the highest. */
export type Rail = [x0: number, y0: number, x1: number, y1: number];

/**
 * A handle the reader drags: free (`x`, `y`, given to the Sim's `drag`), bound to a param (on a rail, its value the knob's place
 * along it; or at `x`, `y`, dragged through `drag`: either way the param's slider to the keyboard), or on a rail over the time
 * (scrubbing it; the Sim needs a duration).
 */
export type SimHandle = (
	| { id?: string; x: number; y: number; label: string }
	| { param: string; rail: Rail; stops?: number[]; label?: string; id?: string }
	| { param: string; x: number; y: number; label?: string; id?: string }
	| { time: true; rail: Rail; label?: string }
) & { tone?: Tone | undefined; r?: number };

/** A role colour for a knob, the concept it moves (its --knob-tint); the slider's fill without one. */
export type Tone = "accent" | "info" | "ok" | "warn" | "bad";

/** A handle as its knob shows it: where it is, its name and, on a rail, its value as a slider has one. */
export interface Spot {
	key: string;
	kind: "free" | "param" | "time";
	/** What the knob moves: its param's id, a free knob's id (or place), or "time". */
	name: string;
	x: number;
	y: number;
	label: string;
	tone?: Tone | undefined;
	/** The radius of the drawn part the knob stands for, in CSS pixels: no disc of its own. */
	r?: number | undefined;
	rail?: Rail;
	/** Where along the rail a param knob's values sit (0 to 1, one per value), when not evenly. */
	stops?: number[];
	/** A rail knob's value, out of `max` (an index into the param's values, or the time), and its text. */
	now?: number;
	max?: number;
	text?: string;
}

/** What a knob asks of its Sim: hold or let go, a point to go to (canvas pixels), a key's move, or a slider's step. */
export type KnobAct =
	| { hover: boolean }
	| { grab: true }
	| { drop: true }
	| { to: [number, number] }
	| { by: [number, number] }
	| { step: number };

/** The point `f` of the way along `rail`. */
export const along = ([x0, y0, x1, y1]: Rail, f: number): [number, number] => [
	x0 + (x1 - x0) * f,
	y0 + (y1 - y0) * f,
];

/** How far along `rail` the point nearest (x, y) is, from 0 to 1; none on a rail under 4 px (seen end-on). */
export function project([x0, y0, x1, y1]: Rail, x: number, y: number): number | undefined {
	const dx = x1 - x0;
	const dy = y1 - y0;
	const length2 = dx * dx + dy * dy;
	// A rail seen end-on (a 3D view turned along it) is a point: a drag on it asks for nothing.
	return length2 < 16
		? undefined
		: Math.min(1, Math.max(0, ((x - x0) * dx + (y - y0) * dy) / length2));
}

const ARROWS: Record<string, [number, number]> = {
	ArrowLeft: [-1, 0],
	ArrowRight: [1, 0],
	ArrowUp: [0, -1],
	ArrowDown: [0, 1],
};
/** A slider's keys as steps: right and up increase; a page is ten steps (the Sim makes it a tenth of the rail). */
const STEPS: Record<string, number> = {
	ArrowLeft: -1,
	ArrowDown: -1,
	ArrowRight: 1,
	ArrowUp: 1,
	PageDown: -10,
	PageUp: 10,
	Home: -1e9,
	End: 1e9,
};

/** The act a key asks for on a knob of `kind`, or none. */
function keyAct(kind: Spot["kind"], key: string, shift: boolean): KnobAct | undefined {
	if (kind === "free") {
		const arrow = ARROWS[key];
		return arrow && { by: shift ? [arrow[0] * 4, arrow[1] * 4] : arrow };
	}
	const step = STEPS[key];
	return step === undefined
		? undefined
		: { step: shift && Math.abs(step) === 1 ? step * 10 : step };
}

/** Writes a spot's place and value on its knob, without rendering it again. */
export function placeKnob(button: HTMLButtonElement | undefined, spot: Spot) {
	if (!button) {
		return;
	}
	button.style.left = `${spot.x}px`;
	button.style.top = `${spot.y}px`;
	if (spot.kind !== "free") {
		button.setAttribute("aria-valuenow", String(spot.now ?? 0));
		button.setAttribute("aria-valuemax", String(spot.max ?? 0));
		if (spot.text === undefined) {
			button.removeAttribute("aria-valuetext");
		} else {
			button.setAttribute("aria-valuetext", spot.text);
		}
	}
}

/** Whether the knobs shown must render again for `spots`: another count, kind or name. */
export const knobsChanged = (spots: Spot[], shown: Spot[] | null): boolean =>
	shown === null ||
	spots.length !== shown.length ||
	spots.some(
		(spot, i) =>
			spot.key !== shown[i]?.key ||
			spot.label !== shown[i]?.label ||
			spot.kind !== shown[i]?.kind ||
			spot.tone !== shown[i]?.tone ||
			spot.r !== shown[i]?.r,
	);

/** The pointer at `event` in the canvas's CSS pixels: the canvas is the knob's first sibling. */
function inCanvas(button: HTMLElement, event: PointerEvent): [number, number] {
	const canvas = button.parentElement?.querySelector("canvas");
	const r = canvas?.getBoundingClientRect() ?? { left: 0, top: 0 };
	return [event.clientX - r.left, event.clientY - r.top];
}

/** A knob's inline style: its place, its tone and, for a drawn part, that part's radius. */
const knobStyle = (spot: Spot): string =>
	[
		`left:${spot.x}px;top:${spot.y}px`,
		...(spot.tone ? [`--knob-tint:var(--${spot.tone})`] : []),
		...(spot.r ? [`--knob-r:${spot.r}px`] : []),
	].join(";");

/**
 * Whether a knob is in the reader's hands (pointed at, held or focused), told to the Sim on each change, so it can show the
 * knob's rail while it is.
 */
function useActive(act: (act: KnobAct) => void) {
	const [hands] = useState({ over: false, held: false, focused: false, on: false });
	return (change: Partial<typeof hands>) => {
		Object.assign(hands, change);
		const on = hands.over || hands.held || hands.focused;
		if (on !== hands.on) {
			hands.on = on;
			act({ hover: on });
		}
	};
}

/** One knob: a pointer drags it from where it was taken (it does not jump to the pointer), keys move or step it. */
function Knob({
	spot,
	act,
	refAt,
}: {
	spot: Spot;
	act: (act: KnobAct) => void;
	refAt: (el: HTMLButtonElement | null) => void;
}) {
	const [grip] = useState({ id: -1, dx: 0, dy: 0 });
	const active = useActive(act);
	const slider = spot.kind !== "free";
	const end = (event: PointerEvent) => {
		if (grip.id === event.pointerId) {
			grip.id = -1;
			(event.currentTarget as HTMLElement).removeAttribute("data-dragging");
			act({ drop: true });
			active({ held: false });
		}
	};
	return (
		<button
			type="button"
			class="knob"
			ref={refAt}
			aria-label={spot.label}
			data-part={spot.r ? "" : undefined}
			{...(slider && {
				role: "slider",
				"aria-valuemin": 0,
				"aria-valuemax": spot.max,
				"aria-valuenow": spot.now,
				"aria-valuetext": spot.text,
			})}
			style={knobStyle(spot)}
			onPointerEnter={() => active({ over: true })}
			onPointerLeave={() => active({ over: false })}
			onFocus={() => active({ focused: true })}
			onBlur={() => active({ focused: false })}
			onPointerDown={(event) => {
				const el = event.currentTarget;
				el.setPointerCapture(event.pointerId);
				el.setAttribute("data-dragging", "");
				const [x, y] = inCanvas(el, event);
				// Where the knob is now (placeKnob moves it between renders), not where it was rendered.
				const dx = x - Number.parseFloat(el.style.left);
				const dy = y - Number.parseFloat(el.style.top);
				Object.assign(grip, { id: event.pointerId, dx, dy });
				active({ held: true });
				act({ grab: true });
			}}
			onPointerMove={(event) => {
				if (grip.id === event.pointerId) {
					const [x, y] = inCanvas(event.currentTarget, event);
					act({ to: [x - grip.dx, y - grip.dy] });
				}
			}}
			onPointerUp={end}
			onPointerCancel={end}
			onKeyDown={(event) => {
				const asked = keyAct(spot.kind, event.key, event.shiftKey);
				if (asked) {
					event.preventDefault();
					act({ grab: true });
					act(asked);
					act({ drop: true });
				}
			}}
		/>
	);
}

/** The knobs over the canvas, in the handles' order; `buttons` holds them for placeKnob. */
export function Knobs({
	spots,
	buttons,
	act,
}: {
	spots: Spot[];
	buttons: { current: HTMLButtonElement[] };
	act: (i: number, act: KnobAct) => void;
}) {
	return (
		<>
			{spots.map((spot, i) => (
				<Knob
					key={spot.key}
					spot={spot}
					act={(asked) => act(i, asked)}
					refAt={(el) => {
						if (el) {
							buttons.current[i] = el;
						}
					}}
				/>
			))}
		</>
	);
}
