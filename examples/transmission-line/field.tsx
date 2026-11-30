"use client";
/* Where Z₀ comes from: two wires of diameter d at centre distance D, running along z, and the field round them in cuts across the
   pair, the same in every cut. Each wire is an equipotential, so the field outside is exactly that of two line charges ±λ at ±b,
   b = √(a² − (d/2)²) with a = D/2: its field lines are circles through both charges, and its equipotentials circles round each.
   Field lines leave the charge at even angles, so each carries the same flux and their density is |E|; they crowd on the facing
   sides as the wires close in. Drawn as line art in orthographic projection, so seen end on it is the flat cross-section; the
   reader turns it by dragging the background and drags either wire's near end along the axis: the pair moves apart about its
   middle, the wire taken staying under the pointer, and Z₀ = (η₀/π) acosh(D/d) follows. World units are wire diameters, +x to
   the right, +y up and +z toward the reader at yaw 0. */
import {
	type Camera,
	type Scene,
	type SceneStyle,
	type SimHandle,
	type SimValues,
	type SimView,
	scene,
	type Vec3,
} from "kit";

/** The spacings D/d the knobs offer: a range, so dragging is smooth. */
export const SPACING: [number, number, number] = [1.1, 6, 0.1];
const [MIN, MAX] = SPACING;
/** The authored camera, the still frame: from the front, a little left and above, so the cuts behind the first show. Arrow
    keys turn it by 6°, so five to the right and three down reach the end-on view. */
export const FIELD_CAMERA: Camera = { yaw: -30, pitch: 18 };

const ETA0 = 376.73;
const R = 0.5;
const LINES = 16;
/** Equipotentials drawn between each wire and the middle plane, evenly in voltage. */
const LEVELS = 3;
/** The pair runs from its front end at z = FRONT back to z = −FRONT, the camera turning about its middle; the cuts behind the
    front one, each a rib round the pair, reach RIB wire diameters past the wires. */
const FRONT = 3;
const CUTS = [1, -1, -3];
const RIB = 1.6;
/** The scale against the flat figure's, so the whole pair fits at the authored camera. */
const SHRINK = 0.85;

type Pt = [number, number];

/** The camera drawn with: the orbit's, orthographic, so every cut lines up with the first end on. */
const cameraOf = (v: SimView): Camera => ({ ...(v.camera ?? FIELD_CAMERA), distance: Infinity });

/** Pixels per wire diameter: the flat cross-section's (the widest pair and its dimensions fit), a little less. */
const scaleOf = (v: SimView) => SHRINK * Math.min(v.w / (MAX + 2.2), v.h / 3.7);

/** The scene in the canvas, a fixed scale whatever the camera; `box`, the front cut's half width and height, fills it end on. */
function view3d(v: SimView) {
	const s = scaleOf(v);
	const zoom = (4 * s) / Math.min(v.w, v.h);
	return {
		s: scene(v, { ...cameraOf(v), zoom }, { fade: 0.7 }),
		box: [v.w / (2 * s), v.h / (2 * s)] as Pt,
		scale: s,
	};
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

/** How strongly a point of a cut is drawn: whole inside, fading out over the last quarter towards the cut's edge. */
function fade([bx, by]: Pt, [x, y]: Pt): number {
	const edge = Math.max(Math.abs(x / bx), Math.abs(y / by));
	return Math.min(1, Math.max(0, (1 - edge) / 0.25));
}

/**
 * One field line in a cut: the runs of it outside both wires and inside the cut, each a list of points about `gap` apart (5 px), from the
 * + wire towards the − wire.
 */
function runs(box: Pt, p: SimValues, theta: number, gap: number): Pt[][] {
	const { a, b } = geometry(p);
	const out: Pt[][] = [];
	let run: Pt[] = [];
	for (let u = -9; u <= 9; u += 0.01) {
		const pt = onLine(b, theta, Math.exp(u));
		const [x, y] = pt;
		const inside = Math.hypot(x - a, y) < R || Math.hypot(x + a, y) < R;
		if (inside || !(fade(box, pt) > 0)) {
			if (run.length > 1) {
				out.push(run);
			}
			run = [];
			continue;
		}
		const last = run[run.length - 1];
		if (!last || Math.hypot(x - last[0], y - last[1]) > gap) {
			run.push(pt);
		}
	}
	if (run.length > 1) {
		out.push(run);
	}
	return out;
}

/** The field lines of one spacing and cut size, traced once and kept while the reader turns the view. */
const traced = new Map<string, Pt[][][]>();
function fieldLines(box: Pt, p: SimValues, gap: number): Pt[][][] {
	const key = `${p.spacing}:${box.join(":")}:${gap.toFixed(4)}`;
	let lines = traced.get(key);
	if (!lines) {
		lines = Array.from({ length: LINES }, (_, k) =>
			runs(box, p, ((k + 0.5) / LINES) * 2 * Math.PI, gap),
		);
		if (traced.size > 3) {
			traced.clear();
		}
		traced.set(key, lines);
	}
	return lines;
}

/** A polyline in the cut at z, in pieces fading towards the cut's edge from `style.alpha`. */
function faded(s: Scene, box: Pt, pts: Pt[], z: number, style: SceneStyle & { alpha: number }) {
	for (let i = 1; i < pts.length; i++) {
		const [p, q] = [pts[i - 1] as Pt, pts[i] as Pt];
		const alpha = style.alpha * Math.min(fade(box, p), fade(box, q));
		if (alpha > 0.02) {
			s.line(
				[
					[...p, z],
					[...q, z],
				],
				{ ...style, alpha },
			);
		}
	}
}

/** A run drawn in the cut at z; the front cut's has an arrowhead at its middle pointing along E. */
function drawRun(s: Scene, box: Pt, run: Pt[], z: number, front: boolean) {
	faded(s, box, run, z, { width: 1.25, alpha: 0.6 });
	const m = Math.floor(run.length / 2);
	const [p, q] = [run[m - 1], run[m + 1]];
	if (front && p && q && run.length > 8 && fade(box, q) > 0.6) {
		s.arrow([...p, z], [...q, z], { width: 1.25, alpha: 0.6 });
	}
}

/**
 * The equipotentials of a cut: circles |z − b| / |z + b| = k round each charge, evenly in voltage between the wire's surface and
 * the middle plane, dashed in their wire's colour and fading towards the cut's edge.
 */
function equipotentials(s: Scene, box: Pt, p: SimValues, z: number) {
	const { a, b } = geometry(p);
	const wireK = Math.log((a + R - b) / (a + R + b));
	for (let j = 1; j <= LEVELS; j++) {
		const k = Math.exp((wireK * j) / (LEVELS + 1));
		const centre = (b * (1 + k * k)) / (1 - k * k);
		const radius = (2 * b * k) / (1 - k * k);
		for (const side of [1, -1]) {
			const circle = Array.from({ length: 65 }, (_, i): Pt => {
				const t = (i / 64) * 2 * Math.PI;
				return [side * centre + radius * Math.cos(t), radius * Math.sin(t)];
			});
			const color = side > 0 ? "--accent" : "--info";
			faded(s, box, circle, z, { color, width: 1, dash: [3, 4], alpha: 0.55 });
		}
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
	const path = Array.from({ length: 13 }, (_, i): Vec3 => [x, 0, FRONT - (i * FRONT) / 6]);
	s.tube(path, R, { fill, sides: 20 });
	for (const z of [FRONT, -FRONT]) {
		s.poly(ring(x, z), { fill, shade: false });
	}
}

/** The end of the pair nearer the reader as the camera sees it: z = ±FRONT. */
function nearEnd(s: Scene): number {
	return s.point([0, 0, FRONT])[2] >= s.point([0, 0, -FRONT])[2] ? FRONT : -FRONT;
}

/** A dimension line in the near end's plane from x0 to x1 at height y and depth z (world units), with end ticks `tick` long each way and its name. */
function dimension(s: Scene, [x0, x1]: Pt, [y, z, tick]: Vec3, name: string, below: boolean) {
	const style = { color: "--muted", width: 1 };
	s.line(
		[
			[x0, y, z],
			[x1, y, z],
		],
		style,
	);
	for (const x of [x0, x1]) {
		s.line(
			[
				[x, y - tick, z],
				[x, y + tick, z],
			],
			style,
		);
	}
	s.label(name, [(x0 + x1) / 2, y, z], {
		color: "--muted",
		size: 14,
		offset: [0, below ? 14 : -13],
	});
}

/** The front cut, at z = FRONT: the field over the whole canvas, its equipotentials and arrows, as the flat cross-section drew it. */
function frontCut(s: Scene, box: Pt, p: SimValues, scale: number) {
	equipotentials(s, box, p, FRONT);
	for (const line of fieldLines(box, p, 5 / scale)) {
		for (const run of line) {
			drawRun(s, box, run, FRONT, true);
		}
	}
}

/** The cuts behind it: the same field in a box round the pair, without arrows, so they read as ribs along the line. */
function ribs(s: Scene, p: SimValues, scale: number) {
	const box: Pt = [geometry(p).a + R + RIB, R + RIB];
	const lines = fieldLines(box, p, 5 / scale);
	for (const z of CUTS) {
		equipotentials(s, box, p, z);
		for (const line of lines) {
			for (const run of line) {
				drawRun(s, box, run, z, false);
			}
		}
	}
}

export function fieldDraw(v: SimView, _state: unknown, p: SimValues) {
	const { s, box, scale } = view3d(v);
	const { a } = geometry(p);
	const near = nearEnd(s);
	frontCut(s, box, p, scale);
	ribs(s, p, scale);
	wire(s, a, 1);
	wire(s, -a, -1);
	const tick = 5 / scale;
	dimension(s, [-a - R, -a + R], [-R - 14 / scale, near, tick], "d", true);
	dimension(s, [-a, a], [-R - 44 / scale, near, tick], "D", true);
	s.flush();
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
