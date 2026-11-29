"use client";
/* Where Z₀ comes from: two wires of diameter d at centre distance D, running along z, and the electric field between them drawn in
   their front cross-section (it is the same all along the line). In a cross-section each
   wire is a line charge ±λ, whose field falls as 1/r: E = Σ λᵢ (r − rᵢ) / |r − rᵢ|², constants dropped. Field lines start on
   the + wire (orange) and end on the − wire (blue), twelve per wire, so their density follows |E|. The reader turns the camera
   by dragging; end on, it is the textbook two-wire picture. The + wire's front end is a knob that moves it outward: both wires
   move apart symmetrically and Z₀ = (η₀/π) acosh(D/d) grows. */
import {
	type Camera,
	type Scene,
	type SimHandle,
	type SimValues,
	type SimView,
	scene,
	type Vec3,
} from "kit";

/** The spacings D/d the slider and the knob offer. */
export const SPACINGS = [1.25, 1.5, 2, 3, 4, 6];
export const SPACING_TEXTS = SPACINGS.map((s) => `D/d ${s}`);
/** The authored camera, the still frame: obliquely from the front left and a little above. */
export const FIELD_CAMERA: Camera = { yaw: -30, pitch: 16 };

const ETA0 = 376.73;
/** Wire radius and diameter, and the wires' length along z, in world units. */
const R = 0.12;
const D_WIRE = 2 * R;
const FRONT = 1.2;
/** The cross-section the lines are traced in: |x| ≤ BX, |y| ≤ BY; they fade out towards its edge. */
const BX = 1.35;
const BY = 0.95;
const LINES_PER_WIRE = 12;
const STEP = 0.012;
/** The traced lines are kept at about this spacing of points, enough for a smooth curve and few segments to sort. */
const KEEP = 0.07;

type Line = Vec3[];

const half = (p: SimValues) => ((p.spacing ?? 2) * D_WIRE) / 2;

/** The field at (x, y) of +λ at (a, 0) and −λ at (−a, 0). */
function field(a: number, x: number, y: number): [number, number] {
	const [px, nx] = [x - a, x + a];
	const rp = px * px + y * y || 1e-9;
	const rn = nx * nx + y * y || 1e-9;
	return [px / rp - nx / rn, y / rp - y / rn];
}

/**
 * One field line from the + wire's surface at angle `angle`, followed along E by midpoint steps until it reaches the − wire or
 * leaves the cross-section; its points in the plane z = 0, thinned to about KEEP apart.
 */
function trace(a: number, angle: number): Line {
	let x = a + (R + 0.004) * Math.cos(angle);
	let y = (R + 0.004) * Math.sin(angle);
	const pts: Line = [[x, y, 0]];
	let run = 0;
	const along = (ax: number, ay: number): [number, number] => {
		const [ex, ey] = field(a, ax, ay);
		const m = Math.hypot(ex, ey) || 1;
		return [ex / m, ey / m];
	};
	for (let i = 0; i < 1200; i++) {
		const [ux, uy] = along(x, y);
		const [mx, my] = along(x + (ux * STEP) / 2, y + (uy * STEP) / 2);
		x += mx * STEP;
		y += my * STEP;
		run += STEP;
		const ended = Math.hypot(x + a, y) < R || Math.abs(x) > BX || Math.abs(y) > BY;
		if (run >= KEEP || ended) {
			pts.push([x, y, 0]);
			run = 0;
		}
		if (ended) {
			break;
		}
	}
	return pts;
}

/**
 * The field lines for wires at ±a, each pointing along E: traced from the + wire; the − wire's are the + wire's mirrored, run
 * backwards, kept only for lines that left the section (the rest are the + wire's own lines arriving).
 */
function linesFor(a: number): Line[] {
	const out: Line[] = [];
	for (let k = 0; k < LINES_PER_WIRE; k++) {
		const line = trace(a, ((k + 0.5) / LINES_PER_WIRE) * 2 * Math.PI);
		out.push(line);
		const last = line[line.length - 1] ?? [0, 0, 0];
		if (Math.hypot(last[0] + a, last[1]) >= R) {
			out.push(line.map(([x, y]): Vec3 => [-x, y, 0]).reverse());
		}
	}
	return out;
}

/** Traced once per spacing: orbiting redraws every frame and must not trace again. */
const cache = new Map<number, Line[]>();
function lines(a: number): Line[] {
	let found = cache.get(a);
	if (!found) {
		found = linesFor(a);
		cache.set(a, found);
	}
	return found;
}

/** What the figure must show: the front section (where its lines are not faded), and the wires' far ends at the widest spacing. */
const BOX: Vec3[] = [
	...[-1, 1].flatMap((sx) => [-1, 1].map((sy): Vec3 => [sx * BX, sy * BY * 0.8, FRONT])),
	...[-1, 1].flatMap((sx) => [-1, 1].map((sy): Vec3 => [(sx * 6 * D_WIRE) / 2, sy * R, -FRONT])),
];

/** The middle of the box's drawing and its size, through `cam`, in canvas pixels. */
function extent(v: SimView, cam: Camera) {
	const pts = BOX.map((p) => scene(v, cam).point(p));
	const [x0, x1] = [Math.min(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[0]))];
	const [y0, y1] = [Math.min(...pts.map((p) => p[1])), Math.max(...pts.map((p) => p[1]))];
	return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, w: x1 - x0, h: y1 - y0 };
}

/**
 * The camera and where the drawing's origin goes: the orbit's yaw and pitch (else the authored ones), zoomed so the box, as the
 * authored camera sees it, fills the canvas (a zoom that does not change while orbiting, so the figure does not breathe as it
 * turns), and shifted so the box's middle, as this camera sees it, is the canvas's.
 */
function camera(v: SimView): { camera: Camera; dx: number; dy: number } {
	const { yaw, pitch } = { ...FIELD_CAMERA, ...v.camera };
	const authored = extent(v, { ...FIELD_CAMERA, zoom: 1, distance: 9 });
	const zoom = Math.min((0.96 * v.w) / authored.w, (0.92 * v.h) / authored.h);
	const cam = { yaw, pitch, zoom, distance: 9 };
	const now = extent(v, cam);
	return { camera: cam, dx: v.w / 2 - now.x, dy: v.h / 2 - now.y };
}

/** How strongly a point of the section is drawn: whole near the wires, fading out towards the section's edge. */
const fade = ([x, y]: Vec3) => {
	const edge = Math.max(Math.abs(x) / BX, Math.abs(y) / BY);
	return Math.min(1, Math.max(0, (1 - edge) / 0.3));
};

/** The section's field lines at z, with an arrowhead each at its middle; `strength` the lines' alpha where they are whole. */
function section(s: Scene, a: number, z: number, strength: number) {
	for (const line of lines(a)) {
		const at = line.map(([x, y]): Vec3 => [x, y, z]);
		for (let i = 1; i < at.length; i++) {
			const p = at[i - 1] as Vec3;
			const q = at[i] as Vec3;
			const alpha = strength * Math.min(fade(p), fade(q));
			if (alpha > 0.02) {
				s.line([p, q], { color: "--ink", width: 1.25, alpha });
			}
		}
		const m = Math.floor(at.length / 2);
		const [p, q] = [at[m - 1], at[m]];
		if (p && q && strength > 0.5 && fade(q) > 0.5) {
			s.arrow(p, q, { color: "--ink", width: 1, alpha: strength * fade(q) });
		}
	}
}

/** A wire: a tube along z, its front end a disc in its charge's colour with the sign on it. */
function wire(s: Scene, x: number, sign: 1 | -1) {
	const colour = sign > 0 ? "--accent" : "--info";
	s.tube(
		[
			[x, 0, -FRONT],
			[x, 0, FRONT],
		],
		R,
		{ fill: "--muted", sides: 14 },
	);
	const cap = Array.from({ length: 20 }, (_, i): Vec3 => {
		const t = (i / 20) * 2 * Math.PI;
		return [x + R * Math.cos(t), R * Math.sin(t), FRONT];
	});
	s.poly(cap, { fill: colour, shade: false });
	s.label(sign > 0 ? "+" : "−", [x, 0, FRONT], { color: "--bg", size: 18 });
}

/** D, dimensioned under the front section, and the knob's rail with a tick at each spacing offered. */
function measures(s: Scene, a: number) {
	const y = -0.42;
	const tick = (x: number): Vec3[] => [
		[x, y - 0.05, FRONT],
		[x, y + 0.05, FRONT],
	];
	s.line(
		[
			[-a, y, FRONT],
			[a, y, FRONT],
		],
		{ color: "--muted", width: 1 },
	);
	s.line(tick(-a), { color: "--muted", width: 1 });
	s.line(tick(a), { color: "--muted", width: 1 });
	s.label("D", [0, y - 0.13, FRONT], { color: "--muted" });
	const ends = SPACINGS.map((spacing) => (spacing * D_WIRE) / 2);
	s.line(
		[
			[ends[0] ?? 0, 0, FRONT],
			[ends[ends.length - 1] ?? 0, 0, FRONT],
		],
		{ color: "--rule-strong", width: 1, dash: [2, 3] },
	);
}

export function fieldDraw(v: SimView, _state: unknown, p: SimValues) {
	const a = half(p);
	const { camera: cam, dx, dy } = camera(v);
	const s = scene(v, cam);
	measures(s, a);
	section(s, a, FRONT, 0.7);
	wire(s, a, 1);
	wire(s, -a, -1);
	v.ctx.save();
	v.ctx.translate(dx, dy);
	s.flush();
	v.ctx.restore();
}

/** The knob on the + wire's front end, on a rail along x from the closest spacing to the widest, each spacing at its wire's place. */
export function fieldKnobs(_state: unknown, _p: SimValues, v: SimView): SimHandle[] {
	const { camera: cam, dx, dy } = camera(v);
	const s = scene(v, cam);
	const places = SPACINGS.map((spacing) => s.point([(spacing * D_WIRE) / 2, 0, FRONT]));
	const [x0, y0] = places[0] ?? [0, 0];
	const [x1, y1] = places[places.length - 1] ?? [0, 0];
	const length = Math.hypot(x1 - x0, y1 - y0) || 1;
	const stops = places.map(([x, y]) => Math.hypot(x - x0, y - y0) / length);
	return [
		{ param: "spacing", rail: [x0 + dx, y0 + dy, x1 + dx, y1 + dy], stops, label: "Wire spacing" },
	];
}

/** The key number: Z₀ of the pair at this spacing. */
export function fieldReadout(_state: unknown, p: SimValues): string {
	const ratio = p.spacing ?? 2;
	return `D/d = ${ratio} · Z₀ = ${Math.round((ETA0 / Math.PI) * Math.acosh(ratio))} Ω`;
}
