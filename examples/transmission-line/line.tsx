"use client";
/* A lossless line of one-way delay T (length 1, speed 1 in units of T), driven through a source resistance equal to Z0, so the
   source launches V+ = Vs/2 and absorbs whatever comes back. The load reflects Γ = (ZL − Z0)/(ZL + Z0) of the wave that reaches it:
   V(x, t) = f(t − x) + Γ f(t − 2 + x) for 0 ≤ x ≤ 1, d'Alembert's solution of the telegrapher's equations, with f the launched
   wave in units of V+. Voltage is coloured by sign, the accent for positive and --info for negative, on the cable and under the
   curve alike. */
import type { SimValues, SimView } from "kit";

/** "Open" and "a step": JSON has no Infinity, so the page passes this stand-in, which no reader setting reaches. */
const OPEN = 1e9;
export const LOADS = [0, 0.2, 1 / 3, 0.5, 1, 2, 3, 5, OPEN];
export const LOAD_TEXTS = ["short", "0.2 Z₀", "⅓ Z₀", "½ Z₀", "Z₀", "2 Z₀", "3 Z₀", "5 Z₀", "open"];
export const WIDTHS = [0.1, 0.2, 0.4, OPEN];
export const WIDTH_TEXTS = ["0.1 T", "0.2 T", "0.4 T", "step"];

type Line = { t: number };

/** Γ for a load of r times Z0. */
export const gamma = (r: number): number => (r >= OPEN ? 1 : (r - 1) / (r + 1));
/** The edges' rise time, in T: short, so the pulse keeps its shape on the screen. */
const RISE = 0.012;
/** Simulation time before the source launches, so a loop starts on a quiet line. */
const LEAD = 0.15;

/** The launched wave at the source, in units of V+: a pulse of width w with linear edges, or a step. */
function launched(tau: number, w: number): number {
	if (tau <= 0) {
		return 0;
	}
	const up = Math.min(tau / RISE, 1);
	return w >= OPEN ? up : Math.max(0, Math.min(up, (w - tau) / RISE + 1));
}
/** A loop: the pulse there and back with a pause, or a step held a while once the line has settled. */
const period = (w: number) => (w >= OPEN ? 3.4 : 2.3 + w);

export function lineInit(): Line {
	return { t: -LEAD };
}
export function lineStep(s: Line, dt: number, p: SimValues) {
	s.t += dt;
	if (s.t > period(p.width ?? 0.2)) {
		s.t = -LEAD;
	}
}
export function lineReadout(_s: Line, p: SimValues): string {
	const g = gamma(p.load ?? 0);
	const sign = g < 0 ? "−" : "";
	return `Γ = ${sign}${Math.abs(g).toFixed(2)}`;
}

/** The incident and reflected waves and their sum at x along the line (0 at the source, 1 at the load) at time t. */
export function voltages(x: number, t: number, p: SimValues) {
	const w = p.width ?? 0.2;
	const incident = launched(t - x, w);
	const reflected = gamma(p.load ?? 0) * launched(t - 2 + x, w);
	return { incident, reflected, total: incident + reflected };
}

/** Where the drawing puts things, from the canvas's size. */
function layout(w: number, h: number) {
	const narrow = w < 560;
	const x0 = narrow ? 60 : 120;
	const x1 = w - (narrow ? 24 : 120);
	return { narrow, x0, x1, cable: 40, top: 120, bottom: h - 30 };
}

/** A colour for voltage v (in V+): the accent for positive, --info for negative, its strength growing to full at |v| = 1. */
function voltColor(v: SimView, volts: number, alpha: number): string {
	const [r, g, b] = v.theme.rgb(volts >= 0 ? "--accent" : "--info");
	return `rgb(${r} ${g} ${b} / ${Math.min(1, Math.abs(volts)) * alpha})`;
}

/** The source, the two conductors, the load; the gap between the conductors tinted by the voltage across it. */
function drawCable(v: SimView, s: Line, p: SimValues) {
	const { ctx, theme, w, h } = v;
	const { narrow, x0, x1, cable: y } = layout(w, h);
	const gap = 18;
	const fill = ctx.createLinearGradient(x0, 0, x1, 0);
	for (let i = 0; i <= 96; i++) {
		fill.addColorStop(i / 96, voltColor(v, voltages(i / 96, s.t, p).total, 0.75));
	}
	ctx.fillStyle = fill;
	ctx.fillRect(x0, y - gap, x1 - x0, gap * 2);
	ctx.strokeStyle = theme.color("--ink");
	ctx.lineWidth = 2;
	ctx.beginPath();
	for (const dy of [-gap, gap]) {
		ctx.moveTo(x0, y + dy);
		ctx.lineTo(x1, y + dy);
	}
	ctx.stroke();
	drawSource(v, x0, y, gap);
	drawLoad(v, x1, y, gap, p.load ?? 0);
	ctx.font = `13px ${theme.font}`;
	ctx.fillStyle = theme.color("--muted");
	ctx.textBaseline = "top";
	ctx.textAlign = "left";
	ctx.fillText(narrow ? "source" : "source, Z₀", x0 - (narrow ? 50 : 64), y + gap + 10);
	ctx.textAlign = "right";
	ctx.fillText(
		`load ${LOAD_TEXTS[LOADS.indexOf(p.load ?? 0)] ?? ""}`,
		x1 + (narrow ? 20 : 64),
		y + gap + 10,
	);
}

/** A generator in series with its Z0 resistor, joined to the line's start. */
function drawSource(v: SimView, x0: number, y: number, gap: number) {
	const { ctx } = v;
	const sx = x0 - 44;
	ctx.beginPath();
	ctx.arc(sx, y, 9, 0, Math.PI * 2);
	ctx.moveTo(sx - 4, y);
	ctx.quadraticCurveTo(sx - 2, y - 5, sx, y);
	ctx.quadraticCurveTo(sx + 2, y + 5, sx + 4, y);
	ctx.moveTo(sx, y - 9);
	ctx.lineTo(sx, y - gap);
	ctx.lineTo(x0 - 30, y - gap);
	ctx.moveTo(x0 - 10, y - gap);
	ctx.lineTo(x0, y - gap);
	ctx.moveTo(sx, y + 9);
	ctx.lineTo(sx, y + gap);
	ctx.lineTo(x0, y + gap);
	ctx.stroke();
	ctx.strokeRect(x0 - 30, y - gap - 5, 20, 10);
}

/** The load across the line's end: a wire for a short, nothing for open, else a resistor. */
function drawLoad(v: SimView, x1: number, y: number, gap: number, r: number) {
	const { ctx } = v;
	if (r >= OPEN) {
		return;
	}
	ctx.beginPath();
	if (r === 0) {
		ctx.moveTo(x1, y - gap);
		ctx.lineTo(x1, y + gap);
	} else {
		ctx.moveTo(x1, y - gap);
		ctx.lineTo(x1, y - 8);
		ctx.moveTo(x1, y + 8);
		ctx.lineTo(x1, y + gap);
		ctx.rect(x1 - 4, y - 8, 8, 16);
	}
	ctx.stroke();
}

/** The voltage axis: 0 and ±1, +2 V+, in rules and labels. */
function drawAxis(v: SimView, yOf: (volts: number) => number) {
	const { ctx, theme, w, h } = v;
	const { x0, x1, bottom } = layout(w, h);
	ctx.lineWidth = 1;
	ctx.font = `12px ${theme.font}`;
	ctx.fillStyle = theme.color("--muted");
	ctx.textAlign = "right";
	ctx.textBaseline = "middle";
	for (const volts of [-1, 0, 1, 2]) {
		ctx.strokeStyle = theme.color(volts === 0 ? "--rule-strong" : "--rule");
		ctx.setLineDash(volts === 0 ? [] : [2, 4]);
		ctx.beginPath();
		ctx.moveTo(x0, yOf(volts));
		ctx.lineTo(x1, yOf(volts));
		ctx.stroke();
		const text = volts === 0 ? "0" : `${volts > 0 ? "+" : "−"}${Math.abs(volts)} V⁺`;
		ctx.fillText(text, x0 - 8, yOf(volts));
	}
	ctx.setLineDash([]);
	ctx.textAlign = "center";
	ctx.textBaseline = "top";
	ctx.fillText("source end", x0, bottom + 10);
	ctx.fillText("load end", x1, bottom + 10);
}

/** f along the line, sampled at every pixel; `only` keeps the pen up where f is 0, so a part's line does not run along the axis. */
function curve(v: SimView, f: (x: number) => number, yOf: (volts: number) => number, only = false) {
	const { ctx, w, h } = v;
	const { x0, x1 } = layout(w, h);
	const n = Math.max(2, Math.round(x1 - x0));
	ctx.beginPath();
	let pen = false;
	for (let i = 0; i <= n; i++) {
		const x = i / n;
		const on = !only || [x - 1 / n, x, x + 1 / n].some((at) => f(at) !== 0);
		const px = x0 + x * (x1 - x0);
		if (on && pen) {
			ctx.lineTo(px, yOf(f(x)));
		} else if (on) {
			ctx.moveTo(px, yOf(f(x)));
		}
		pen = on;
	}
	ctx.stroke();
}

/** The total's area down to 0, a pixel column at a time, coloured by its sign as the cable is. */
function area(v: SimView, f: (x: number) => number, yOf: (volts: number) => number) {
	const { ctx, w, h } = v;
	const { x0, x1 } = layout(w, h);
	for (let px = x0; px < x1; px++) {
		const volts = f((px + 0.5 - x0) / (x1 - x0));
		if (volts !== 0) {
			ctx.fillStyle = voltColor(v, volts >= 0 ? 1 : -1, 0.2);
			ctx.fillRect(px, Math.min(yOf(0), yOf(volts)), 1, Math.abs(yOf(volts) - yOf(0)));
		}
	}
}

function label(v: SimView, text: string, x: number, y: number) {
	const { ctx, theme } = v;
	ctx.font = `500 13px ${theme.font}`;
	ctx.textAlign = "center";
	ctx.textBaseline = "bottom";
	ctx.lineWidth = 4;
	ctx.strokeStyle = theme.color("--bg");
	ctx.strokeText(text, x, y);
	ctx.fillStyle = theme.color("--muted");
	ctx.fillText(text, x, y);
}

/** Names the incident and reflected waves where each is on the line, over its top (or under it, for a negative one). */
function names(v: SimView, s: Line, p: SimValues, yOf: (volts: number) => number) {
	const { x0, x1 } = layout(v.w, v.h);
	const w = p.width ?? 0.2;
	const span = x1 - x0;
	const at = (x: number) => voltages(x, s.t, p);
	const incidentAt = w < OPEN ? s.t - w / 2 : Math.min(s.t, 1) - 0.12;
	if (incidentAt > 0.04 && incidentAt < 0.96) {
		const top = Math.max(1, at(incidentAt).total);
		label(v, "incident", x0 + incidentAt * span, yOf(top) - 6);
	}
	const reflectedAt = w < OPEN ? 2 - s.t + w / 2 : 2 - s.t + 0.12;
	const g = gamma(p.load ?? 0);
	if (g !== 0 && s.t > 1 && reflectedAt > 0.04 && reflectedAt < 0.96) {
		const { incident, reflected, total } = at(reflectedAt);
		const y = g > 0 ? yOf(Math.max(total, incident)) - 6 : yOf(Math.min(total, reflected, 0)) + 22;
		label(v, "reflected", x0 + reflectedAt * span, y);
	}
}

export function lineDraw(v: SimView, s: Line, p: SimValues) {
	const { ctx, theme, w, h } = v;
	const { x1, top, bottom } = layout(w, h);
	const yOf = (volts: number) => bottom - ((volts + 1.25) / 3.5) * (bottom - top);
	drawCable(v, s, p);
	drawAxis(v, yOf);
	ctx.font = `12px ${theme.font}`;
	ctx.fillStyle = theme.color("--muted");
	ctx.textAlign = "right";
	ctx.textBaseline = "bottom";
	ctx.fillText(`t = ${Math.max(0, s.t).toFixed(2)} T`, x1, top - 8);
	const total = (x: number) => voltages(x, s.t, p).total;
	area(v, total, yOf);
	ctx.lineWidth = 1.5;
	ctx.setLineDash([5, 4]);
	ctx.strokeStyle = theme.color("--muted");
	curve(v, (x) => voltages(x, s.t, p).incident, yOf, true);
	curve(v, (x) => voltages(x, s.t, p).reflected, yOf, true);
	ctx.setLineDash([]);
	ctx.lineWidth = 2.5;
	ctx.strokeStyle = theme.color("--ink");
	curve(v, total, yOf);
	names(v, s, p, yOf);
}
