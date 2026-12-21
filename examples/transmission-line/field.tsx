"use client";
/* Where Z₀ comes from: two wires of diameter d at centre distance D, running along z, and the field round them, the same in every
   cut across the pair. Each wire is an equipotential, so the field outside is exactly that of two line charges ±λ at ±b,
   b = √(a² − (d/2)²) with a = D/2: its field lines are circles through both charges (the one leaving +b at angle θ is centred at
   (0, b·cot θ)), and its equipotentials circles round each. E has no z component.
   Drawn as line art in orthographic projection: 16 field lines evenly in flux, so their density is |E|, with arrows from + to −,
   repeated in cuts all along the pair and fading towards the far end only, each line's run between them swept as a faint
   sheet, and dashed equipotentials at the near end. A line whose loop closes inside a region round the pair is drawn whole;
   one that closes farther out, where the field is weak, only as faint stubs at the wires, so no line reads as a ray going
   outward. End on, the cuts line up into the flat cross-section. The reader turns it by dragging the background and drags
   either wire's near end along the axis: the pair moves apart about its middle, the wire taken staying under the pointer, and
   Z₀ = (η₀/π) acosh(D/d) follows. World units are wire diameters, +x to the right, +y up and +z toward the reader at yaw 0. */
import {
	type Camera,
	type Scene,
	type SimHandle,
	type SimValues,
	type SimView,
	scene,
	type Vec3,
} from "kit";

/** The spacings D/d the knobs offer: a range, so dragging is smooth. */
export const SPACING: [number, number, number] = [1.1, 6, 0.1];
const [MIN, MAX] = SPACING;
/** The authored camera, the still frame: from the front, left and above, so the gap between the wires and the cuts behind
    the first show. Arrow keys turn it by 6°. */
export const FIELD_CAMERA: Camera = { yaw: -24, pitch: 30 };

const ETA0 = 376.73;
const R = 0.5;
/** The pair runs from z = FRONT to z = −FRONT, the camera turning about its middle. */
const FRONT = 2.5;
/** The scale against the flat cross-section's (the widest pair and its dimensions fit the canvas), so the pair and its closed
    loops fit at any angle. */
const SHRINK = 0.76;
/** Field lines per cut, evenly in flux, and the cuts along the pair, the near end's first. */
const LINES = 16;
const CUTS = 6;
/** The far cut's strength against the near one's. */
const FAR = 0.3;
/** A line closes inside the region CLOSE wire diameters past the wires; the sheets reach SHEET_REACH past them. */
const CLOSE = 2.1;
const SHEET_REACH = 1.6;
/** A line that closes outside the region: faint stubs this long from the wires. */
const STUB = 0.8;
const LINE = { width: 1.3, alpha: 0.8 };
const ARROW = { width: 1.6, alpha: 0.95 };
const EQUI = { width: 1, dash: [3, 4], alpha: 0.6 };
const SHEET = { fill: "--muted", alpha: 0.05, shade: false };
/** The sheets' strips along z, each fading a little more towards the far end. */
const SLICES = 5;

type Pt = [number, number];

/** Pixels per wire diameter: a fixed scale whatever the camera, so the figure keeps its size while it turns. */
const scaleOf = (v: SimView) => SHRINK * Math.min(v.w / (MAX + 2.2), v.h / 3.7);

/** The scene drawn orthographic through the orbit's camera, at the fixed scale. */
function view3d(v: SimView) {
	const scale = scaleOf(v);
	const zoom = (4 * scale) / Math.min(v.w, v.h);
	return { s: scene(v, { ...(v.camera ?? FIELD_CAMERA), distance: Infinity, zoom }), scale };
}

/** The half spacing a and the line charges' place b, in wire diameters. */
function geometry(p: SimValues) {
	const a = (p.spacing ?? 2) / 2;
	return { a, b: Math.sqrt(a * a - R * R) };
}

/** The point at parameter t on the field line leaving +b at angle θ: z = b (1 + w) / (1 − w), w = t e^{iθ}. */
function onLine(b: number, theta: number, t: number): Pt {
	const [c, sn] = [Math.cos(theta), Math.sin(theta)];
	const den = 1 - 2 * t * c + t * t;
	return [(b * (1 - t * t)) / den, (2 * b * t * sn) / den];
}

/** How far a point is outside the nearer wire (negative inside one). */
const offWire = (a: number, [x, y]: Pt) => Math.min(Math.hypot(x - a, y), Math.hypot(x + a, y)) - R;

/** The angles of the field lines leaving +, evenly, so each carries the same flux. */
const ANGLES = Array.from({ length: LINES }, (_, k) => ((k + 0.5) / LINES) * 2 * Math.PI);

/** One field line, outside both wires and within 40 diameters, in runs of points about `gap` apart from + towards −. */
function runs(a: number, b: number, theta: number, gap: number): Pt[][] {
	const out: Pt[][] = [];
	let run: Pt[] = [];
	for (let u = -9; u <= 9; u += 0.01) {
		const pt = onLine(b, theta, Math.exp(u));
		if (offWire(a, pt) < 0 || Math.hypot(...pt) > 40) {
			if (run.length > 1) {
				out.push(run);
			}
			run = [];
			continue;
		}
		const last = run[run.length - 1];
		if (!last || Math.hypot(pt[0] - last[0], pt[1] - last[1]) > gap) {
			run.push(pt);
		}
	}
	if (run.length > 1) {
		out.push(run);
	}
	return out;
}

/** The field lines of one spacing, traced once and kept while the reader turns the view. */
const traced = new Map<string, Pt[][][]>();
function fieldLines(p: SimValues, gap: number): Pt[][][] {
	const key = `${p.spacing}:${gap.toFixed(4)}`;
	let found = traced.get(key);
	if (!found) {
		const { a, b } = geometry(p);
		found = ANGLES.map((theta) => runs(a, b, theta, gap));
		if (traced.size > 3) {
			traced.clear();
		}
		traced.set(key, found);
	}
	return found;
}

/** Whether the field line leaving + at θ closes inside the region [ex, ey]: its arc from + to − stays in the box. */
function closes(b: number, theta: number, [ex, ey]: Pt): boolean {
	const t = theta > Math.PI ? 2 * Math.PI - theta : theta;
	const cy = b / Math.tan(t);
	const radius = Math.hypot(b, cy);
	return cy + radius <= ey && (cy >= 0 ? radius : b) <= ex;
}

/** One run in the cut at z at strength k: whole with an arrow at its middle if its line closes, else faint stubs at the wires. */
function cutRun(s: Scene, run: Pt[], z: number, k: number, whole: boolean, a: number) {
	if (whole) {
		s.line(
			run.map(([x, y]): Vec3 => [x, y, z]),
			{ ...LINE, alpha: LINE.alpha * k },
		);
		const m = Math.floor(run.length / 2);
		const [p, q] = [run[m - 1], run[m + 1]];
		if (p && q && run.length > 6) {
			s.arrow([...p, z], [...q, z], { ...ARROW, alpha: ARROW.alpha * k });
		}
		return;
	}
	for (let i = 1; i < run.length; i++) {
		const [p, q] = [run[i - 1] as Pt, run[i] as Pt];
		const alpha = 0.4 * k * Math.max(0, 1 - offWire(a, q) / STUB);
		if (alpha > 0.02) {
			s.line(
				[
					[...p, z],
					[...q, z],
				],
				{ ...LINE, alpha },
			);
		}
	}
}

/**
 * The near cut's equipotentials: circles |z − b| / |z + b| = k round each charge, evenly in voltage between the wire's surface
 * and the middle plane, dashed in their wire's colour; those that fit in the region [ex, ey].
 */
function equipotentials(s: Scene, p: SimValues, z: number, [ex, ey]: Pt) {
	const { a, b } = geometry(p);
	const wireK = Math.log((a + R - b) / (a + R + b));
	for (let j = 1; j <= 3; j++) {
		const k = Math.exp((wireK * j) / 4);
		const centre = (b * (1 + k * k)) / (1 - k * k);
		const radius = (2 * b * k) / (1 - k * k);
		if (centre + radius > ex || radius > ey) {
			continue;
		}
		for (const side of [1, -1]) {
			const circle = Array.from({ length: 41 }, (_, i): Vec3 => {
				const t = (i / 40) * 2 * Math.PI;
				return [side * centre + radius * Math.cos(t), radius * Math.sin(t), z];
			});
			s.line(circle, { ...EQUI, color: side > 0 ? "--accent" : "--info" });
		}
	}
}

/** A closed line's run swept from the near end to the far one as a faint sheet in strips, inside SHEET_REACH of the wires. */
function sheet(s: Scene, run: Pt[], near: number, a: number) {
	const part = run.filter((pt) => offWire(a, pt) <= SHEET_REACH);
	if (part.length < 2) {
		return;
	}
	for (let j = 0; j < SLICES; j++) {
		const [z0, z1] = [near * (1 - (2 * j) / SLICES), near * (1 - (2 * (j + 1)) / SLICES)];
		s.poly(
			[
				...part.map(([x, y]): Vec3 => [x, y, z0]),
				...part.toReversed().map(([x, y]): Vec3 => [x, y, z1]),
			],
			{ ...SHEET, alpha: SHEET.alpha * (1 - ((1 - FAR) * (j + 0.5)) / SLICES) },
		);
	}
}

/** A ring of `n` points of radius R round (x, 0) at z. */
const ring = (x: number, z: number, n = 32): Vec3[] =>
	Array.from({ length: n }, (_, i): Vec3 => {
		const t = (i / n) * 2 * Math.PI;
		return [x + R * Math.cos(t), R * Math.sin(t), z];
	});

/** A wire along z at x: a tube in pieces (so each sorts with the cuts beside it), closed at both ends in its charge's colour. */
function wire(s: Scene, x: number, sign: 1 | -1) {
	const fill = sign > 0 ? "--accent" : "--info";
	const path = Array.from({ length: 11 }, (_, i): Vec3 => [x, 0, FRONT - (i * FRONT) / 5]);
	s.tube(path, R, { fill, sides: 20 });
	for (const z of [FRONT, -FRONT]) {
		s.poly(ring(x, z), { fill, shade: false });
	}
}

/** The end of the pair nearer the reader as the camera sees it: z = ±FRONT. */
function nearEnd(s: Scene): number {
	return s.point([0, 0, FRONT])[2] >= s.point([0, 0, -FRONT])[2] ? FRONT : -FRONT;
}

/**
 * The key to d and D in the figure's top right corner, which the field leaves free: the pair end on at a small scale, moving with
 * the wires, d over the − wire and D under both, each a line with end ticks and its name. Drawn at the wires they lay across the
 * field lines, which fill the plane round them.
 */
function key(v: SimView, a: number) {
	const d = v.w < 600 ? 12 : 20;
	const [cx, cy] = [v.w - 12 - ((MAX + 1) * d) / 2, 28 + d];
	const spans: Array<[string, number, number, number, number]> = [
		["d", -a - R, -a + R, cy - d / 2 - 8, -11],
		["D", -a, a, cy + d / 2 + 8, 12],
	];
	const style = { color: "--muted", width: 1.25 };
	for (const [name, x0, x1, y, dy] of spans) {
		const [left, right] = [cx + x0 * d, cx + x1 * d];
		v.line(
			[
				[left, y],
				[right, y],
			],
			style,
		);
		for (const x of [left, right]) {
			v.line(
				[
					[x, y - 3],
					[x, y + 3],
				],
				style,
			);
		}
		v.label(name, (left + right) / 2, y + dy, { color: "--muted" });
	}
	v.dot(cx - a * d, cy, { r: d / 2, color: "--info" });
	v.dot(cx + a * d, cy, { r: d / 2, color: "--accent" });
}

export function fieldDraw(v: SimView, _state: unknown, p: SimValues) {
	const { s, scale } = view3d(v);
	const { a, b } = geometry(p);
	const near = nearEnd(s);
	const region: Pt = [a + R + CLOSE, R + CLOSE];
	const all = fieldLines(p, 8 / scale);
	for (let c = 0; c < CUTS; c++) {
		const f = c / (CUTS - 1);
		const z = near * (1 - 2 * f);
		const k = 1 - (1 - FAR) * f;
		if (c === 0) {
			equipotentials(s, p, z, region);
		}
		ANGLES.forEach((theta, n) => {
			const whole = closes(b, theta, region);
			for (const run of all[n] ?? []) {
				cutRun(s, run, z, k, whole, a);
				if (c === 0 && whole) {
					sheet(s, run, near, a);
				}
			}
		});
	}
	wire(s, a, 1);
	wire(s, -a, -1);
	s.flush();
	key(v, a);
	const size = Math.round(Math.min(30, Math.max(14, R * scale * 0.9)));
	for (const [x, sign] of [
		[a, "+"],
		[-a, "−"],
	] as const) {
		const [px, py] = s.point([x, 0, near]);
		v.label(sign, px, py + 1, { color: "--bg", size, weight: 600, halo: false });
	}
}

/**
 * Both wires are knobs on the one spacing, at their near end: each on a rail along the axis from its place at the closest spacing
 * to the widest, projected through the camera, so the wire taken follows the pointer and the other mirrors it.
 */
export function fieldKnobs(_state: unknown, _p: SimValues, v: SimView): SimHandle[] {
	const { s, scale } = view3d(v);
	const z = nearEnd(s);
	const at = (spacing: number, side: number) => s.point([(side * spacing) / 2, 0, z]);
	const rail = (side: number): [number, number, number, number] => [
		...(at(MIN, side).slice(0, 2) as Pt),
		...(at(MAX, side).slice(0, 2) as Pt),
	];
	const r = R * scale;
	return [
		{ param: "spacing", rail: rail(1), tone: "accent", r, label: "+ wire" },
		{ param: "spacing", id: "minus", rail: rail(-1), tone: "info", r, label: "− wire" },
	];
}

/** The key numbers: the spacing over the diameter, and Z₀ of the pair at it. */
export function fieldReadout(_state: unknown, p: SimValues): string {
	const ratio = p.spacing ?? 2;
	return `D/d = ${ratio.toFixed(1)} · Z₀ = ${Math.round((ETA0 / Math.PI) * Math.acosh(ratio))} Ω`;
}
