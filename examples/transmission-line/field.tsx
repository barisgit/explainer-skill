"use client";
/* Where Z₀ comes from: two wires of diameter d at centre distance D, cut across, the cut the same all along the line. Each wire is
   an equipotential, so the field outside is exactly that of two line charges ±λ at ±b, b = √(a² − (d/2)²) with a = D/2: its
   field lines are circles through both charges, and its equipotentials circles round each. Field lines leave the charge at even
   angles, so each carries the same flux and their density is |E|; they crowd on the facing sides as the wires close in. The reader
   drags either wire along the axis: the pair moves apart about its middle, the wire taken staying under the pointer, and
   Z₀ = (η₀/π) acosh(D/d) follows. World units are wire diameters, +x to the right and +y up; canvas y runs down. */
import type { SimHandle, SimValues, SimView } from "kit";

/** The spacings D/d the knobs offer: a range, so dragging is smooth. */
export const SPACING: [number, number, number] = [1.1, 6, 0.1];
const [MIN, MAX] = SPACING;

const ETA0 = 376.73;
const R = 0.5;
const LINES = 16;
/** Equipotentials drawn between each wire and the middle plane, evenly in voltage. */
const LEVELS = 3;

/** The frame: the middle of the canvas and the pixels per wire diameter, so the widest pair and its dimensions fit. */
function frame(v: SimView) {
	const s = Math.min(v.w / (MAX + 2.2), v.h / 3.7);
	return { s, cx: v.w / 2, cy: v.h / 2 };
}

/** The half spacing a and the line charges' place b, in wire diameters. */
function geometry(p: SimValues) {
	const a = (p.spacing ?? 2) / 2;
	return { a, b: Math.sqrt(a * a - R * R) };
}

/** The point at parameter t on the field line leaving +b at angle θ: z = b (1 + w) / (1 − w), w = t e^{iθ}. */
function onLine(b: number, theta: number, t: number): [number, number] {
	const [c, sn] = [Math.cos(theta), Math.sin(theta)];
	const den = 1 - 2 * t * c + t * t;
	return [(b * (1 - t * t)) / den, (2 * b * t * sn) / den];
}

type Px = [number, number];

/** How strongly a point is drawn: whole inside, fading out over the last eighth of the canvas towards its edge. */
function fade(v: SimView, [x, y]: Px): number {
	const edge = Math.max(Math.abs(x / v.w - 0.5), Math.abs(y / v.h - 0.5)) * 2;
	return Math.min(1, Math.max(0, (1 - edge) / 0.25));
}

/**
 * One field line as the canvas shows it: the runs of it outside both wires and inside the canvas, each a list of points about
 * 3 px apart, from the + wire towards the − wire.
 */
function runs(v: SimView, p: SimValues, theta: number): Px[][] {
	const { s, cx, cy } = frame(v);
	const { a, b } = geometry(p);
	const out: Px[][] = [];
	let run: Px[] = [];
	for (let u = -9; u <= 9; u += 0.01) {
		const [x, y] = onLine(b, theta, Math.exp(u));
		const px: Px = [cx + x * s, cy - y * s];
		const inside = Math.hypot(x - a, y) < R || Math.hypot(x + a, y) < R;
		const seen = !inside && fade(v, px) > 0 && Number.isFinite(px[0]);
		if (!seen) {
			if (run.length > 1) {
				out.push(run);
			}
			run = [];
			continue;
		}
		const last = run[run.length - 1];
		if (!last || Math.hypot(px[0] - last[0], px[1] - last[1]) > 3) {
			run.push(px);
		}
	}
	if (run.length > 1) {
		out.push(run);
	}
	return out;
}

/** A run drawn in fading pieces, with an arrowhead at its middle pointing along E. */
function drawRun(v: SimView, run: Px[]) {
	for (let i = 1; i < run.length; i++) {
		const [p, q] = [run[i - 1] as Px, run[i] as Px];
		const alpha = 0.6 * Math.min(fade(v, p), fade(v, q));
		if (alpha > 0.02) {
			v.line([p, q], { width: 1.25, alpha });
		}
	}
	const m = Math.floor(run.length / 2);
	const [p, q] = [run[m - 1], run[m + 1]];
	if (p && q && run.length > 8 && fade(v, q) > 0.6) {
		v.arrow(p[0], p[1], q[0], q[1], { width: 1.25, alpha: 0.6 });
	}
}

/**
 * The equipotentials: circles |z − b| / |z + b| = k round each charge, evenly in voltage between the wire's surface and the
 * middle plane, dashed in their wire's colour.
 */
function equipotentials(v: SimView, p: SimValues) {
	const { s, cx, cy } = frame(v);
	const { a, b } = geometry(p);
	const wireK = Math.log((a + R - b) / (a + R + b));
	for (let j = 1; j <= LEVELS; j++) {
		const k = Math.exp((wireK * j) / (LEVELS + 1));
		const centre = (b * (1 + k * k)) / (1 - k * k);
		const radius = (2 * b * k) / (1 - k * k);
		for (const side of [1, -1]) {
			const ring = Array.from({ length: 97 }, (_, i): Px => {
				const t = (i / 96) * 2 * Math.PI;
				return [cx + (side * centre + radius * Math.cos(t)) * s, cy - radius * Math.sin(t) * s];
			});
			const color = side > 0 ? "--accent" : "--info";
			v.line(ring, { color, width: 1, dash: [3, 4], alpha: 0.55 });
		}
	}
}

/** A dimension line from x0 to x1 at y (pixels) with end ticks and its name. */
function dimension(v: SimView, x0: number, x1: number, y: number, name: string, below: boolean) {
	const style = { color: "--muted", width: 1 };
	v.line(
		[
			[x0, y],
			[x1, y],
		],
		style,
	);
	for (const x of [x0, x1]) {
		v.line(
			[
				[x, y - 5],
				[x, y + 5],
			],
			style,
		);
	}
	v.label(name, (x0 + x1) / 2, y + (below ? 14 : -13), { color: "--muted", size: 14 });
}

/** A wire cut across: a disc in its charge's colour with its sign. */
function wire(v: SimView, x: number, sign: 1 | -1) {
	const { s, cy } = frame(v);
	const r = R * s;
	v.dot(x, cy, { r, fill: sign > 0 ? "--accent" : "--info" });
	const size = Math.round(Math.min(30, Math.max(14, r * 0.9)));
	v.label(sign > 0 ? "+" : "−", x, cy + 1, { color: "--bg", size, weight: 600, halo: false });
}

export function fieldDraw(v: SimView, _state: unknown, p: SimValues) {
	const { s, cx, cy } = frame(v);
	const { a } = geometry(p);
	equipotentials(v, p);
	for (let k = 0; k < LINES; k++) {
		for (const run of runs(v, p, ((k + 0.5) / LINES) * 2 * Math.PI)) {
			drawRun(v, run);
		}
	}
	const [left, right] = [cx - a * s, cx + a * s];
	wire(v, right, 1);
	wire(v, left, -1);
	dimension(v, left, right, cy + R * s + 18, "D", true);
	dimension(v, left - R * s, left + R * s, cy - R * s - 16, "d", false);
}

/**
 * Both wires are knobs on the one spacing: each on a rail along the axis from its place at the closest spacing to the widest, so
 * the wire taken follows the pointer and the other mirrors it.
 */
export function fieldKnobs(_state: unknown, _p: SimValues, v: SimView): SimHandle[] {
	const { s, cx, cy } = frame(v);
	const r = R * s;
	const x = (spacing: number, side: number) => cx + (side * spacing * s) / 2;
	return [
		{ param: "spacing", rail: [x(MIN, 1), cy, x(MAX, 1), cy], tone: "accent", r, label: "+ wire" },
		{
			param: "spacing",
			id: "minus",
			rail: [x(MIN, -1), cy, x(MAX, -1), cy],
			tone: "info",
			r,
			label: "− wire",
		},
	];
}

/** The key numbers: the spacing over the diameter, and Z₀ of the pair at it. */
export function fieldReadout(_state: unknown, p: SimValues): string {
	const ratio = p.spacing ?? 2;
	return `D/d = ${ratio.toFixed(1)} · Z₀ = ${Math.round((ETA0 / Math.PI) * Math.acosh(ratio))} Ω`;
}
