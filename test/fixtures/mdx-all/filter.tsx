"use client";
/* The inverter's signal filter as a Sim: a 12 V step through R into C, its voltage climbing to the supply with time constant RC. */
import type { SimProps, SimValues, SimView } from "kit";

/** The supply, in volts. */
const VS = 12;
/** The time the canvas shows, in milliseconds. */
const SPAN = 10;
/** The capacitances the switch offers, in microfarads. */
export const CAPS = [0.5, 1, 2];
export const CAP_TEXTS = CAPS.map((c) => `${c} µF`);

export interface Filter {
	/** Milliseconds since the step. */
	t: number;
	/** The capacitor's voltage. */
	v: number;
	/** Earlier [t, v] points, for the curve. */
	trace: [number, number][];
}

/** The time constant in milliseconds: R in kΩ times C in µF. */
const tau = (p: SimValues) => (p.r ?? 1) * (p.c ?? 1);

export const filterInit = (): Filter => ({ t: 0, v: 0, trace: [[0, 0]] });

/** dt is in milliseconds (the Sim's rate is ms per second). Exact for any dt: the gap to the supply shrinks by e^(-dt/τ). */
export function filterStep(s: Filter, ms: number, p: SimValues) {
	if (s.t + ms > SPAN) {
		Object.assign(s, filterInit());
		return;
	}
	s.t += ms;
	s.v = VS + (s.v - VS) * Math.exp(-ms / tau(p));
	s.trace.push([s.t, s.v]);
}
// Typed client code can hand it to Sim: a step that changes the state in place is inferred as returning void.
filterStep satisfies SimProps<Filter>["step"];

export function filterDraw({ ctx, w, h, theme }: SimView, s: Filter, p: SimValues) {
	const left = 40;
	const x = (t: number) => left + ((w - left - 12) * t) / SPAN;
	const y = (v: number) => h - 24 - ((h - 48) * v) / VS;
	ctx.strokeStyle = theme.color("--rule-strong");
	ctx.beginPath();
	ctx.moveTo(left, y(VS));
	ctx.lineTo(w - 12, y(VS));
	ctx.moveTo(x(tau(p)), 12);
	ctx.lineTo(x(tau(p)), h - 24);
	ctx.stroke();
	ctx.fillStyle = theme.color("--muted");
	ctx.font = `13px ${theme.font}`;
	ctx.fillText("12 V", 4, y(VS) + 4);
	ctx.fillText("τ", x(tau(p)) + 4, 24);
	ctx.strokeStyle = theme.color("--accent");
	ctx.lineWidth = 2;
	ctx.beginPath();
	for (const [t, v] of s.trace) {
		ctx.lineTo(x(t), y(v));
	}
	ctx.stroke();
}

export const filterReadout = (s: Filter, p: SimValues) =>
	`${s.v.toFixed(1)} V after ${s.t.toFixed(1)} ms; τ = ${tau(p).toFixed(1)} ms`;

/** The lab's trace: the capacitor's voltage over time. */
export const filterTrace = (s: Filter) => s.v;
