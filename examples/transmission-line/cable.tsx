"use client";
/* The opening figure: a two-wire line seen from above and to the side (the reader turns it), its voltage standing on it between the wires: the
   arriving wave a sheet in --info, the returning one in --ok, their sum the ink edge. A pulse runs to the load and back. The load is a knob on a rail
   above the line's end, a tick per load. */
import { type Camera, type SimHandle, type SimValues, type SimView, scene, type Vec3 } from "kit";
import { gamma, LOADS, loadName, OPEN, signed, WIDTH, waves } from "./model.ts";

type Cable = { t: number };

/** One loop: the pulse launched, there, back and gone, in T. */
export const CABLE_LOOP = 2 + WIDTH + 0.2;
const LEAD = 0.1;

export const cableAt = (t: number): Cable => ({ t: t - LEAD });

/** The line in world units: source at X0, load at X1; the wires at ±GAP in z. */
const X0 = -2;
const X1 = 2;
const GAP = 0.2;
/** The load knob's rail stands just past the load, so the knob never covers the end where the waves meet. */
const RAIL_X = X1 + 0.45;
/** How tall a volt of V+ stands. */
const RISE = 0.85;

/** World x at line position u (0 at the source, 1 at the load). */
const wx = (u: number) => X0 + u * (X1 - X0);

/** The rail the load knob rides: upright past the load's end, from short at the bottom to open at the top. */
const RAIL: [Vec3, Vec3] = [
	[RAIL_X, 0, 0],
	[RAIL_X, 1.6, 0],
];
const railY = (i: number) => RAIL[0][1] + ((RAIL[1][1] - RAIL[0][1]) * i) / (LOADS.length - 1);

/** The extremes of all the figure can draw: the source and its name, the line's ends, the waves' reach (a pulse from −V+ to
    V+ anywhere, twice V+ at an open end) and the rail's top. The fit keeps them in the canvas at every load and time. */
const HOLD: Vec3[] = [
	[X0 - 0.25, -0.35, GAP],
	[X0 - 0.25, 0.1, -GAP],
	[X0, RISE, 0],
	[X0, -RISE, 0],
	[X1, -RISE, GAP],
	[X1, 2 * RISE, 0],
	[RAIL_X, RAIL[1][1], 0],
	[RAIL_X, 0, 0],
];

/** The authored camera, the still frame: from the side and a little above, the load nearer the reader. The reader turns it. */
export const CABLE_CAMERA: Camera = { yaw: 22, pitch: 16, distance: 9 };

/** The scene through the orbit's camera; the fit fills the canvas with HOLD as the authored camera sees it, leaving room right
    of the rail for the chosen load's name and Γ, and keeps that size as the reader turns it. */
function view3d(v: SimView) {
	const narrow = v.w < 500;
	return scene(v, undefined, { fit: HOLD, margin: [10, narrow ? 58 : 76, 10, narrow ? 18 : 28] });
}

/** A wave f along the line from u0 to u1 as a sheet, a quad per sample, in its concept's soft tone. */
function sheet(
	s: ReturnType<typeof scene>,
	f: (u: number) => number,
	fill: string,
	[u0, u1]: [number, number] = [0, 1],
) {
	const n = Math.round((u1 - u0) * 140);
	for (let i = 0; i < n; i++) {
		const a = u0 + ((u1 - u0) * i) / n;
		const b = u0 + ((u1 - u0) * (i + 1)) / n;
		const va = f(a);
		const vb = f(b);
		if (Math.abs(va) + Math.abs(vb) > 0.004) {
			s.poly(
				[
					[wx(a), 0, 0],
					[wx(b), 0, 0],
					[wx(b), vb * RISE, 0],
					[wx(a), va * RISE, 0],
				],
				{ fill, shade: false },
			);
		}
	}
}

/** A curve over the line from u0 to u1 at height f(u), as polylines, one per run where f is not 0. */
function edge(u0: number, u1: number, f: (u: number) => number): Vec3[][] {
	const runs: Vec3[][] = [];
	let run: Vec3[] = [];
	const n = Math.round((u1 - u0) * 140);
	for (let i = 0; i <= n; i++) {
		const u = u0 + ((u1 - u0) * i) / n;
		const v = f(u);
		if (Math.abs(v) > 0.004) {
			run.push([wx(u), v * RISE, 0]);
		} else if (run.length) {
			runs.push(run);
			run = [];
		}
	}
	if (run.length) {
		runs.push(run);
	}
	return runs;
}

/** The source: a dark block across the wires' start. The load: a resistor across their end, a bar for a short, nothing open. */
function ends(s: ReturnType<typeof scene>, r: number) {
	const box = (x: number, dx: number, dy: number, dz: number, fill: string) => {
		const at = (sx: number, sy: number, sz: number): Vec3 => [x + sx * dx, sy * dy, sz * dz];
		for (const [a, b, c, d] of [
			[at(-1, 1, -1), at(1, 1, -1), at(1, 1, 1), at(-1, 1, 1)],
			[at(-1, -1, 1), at(1, -1, 1), at(1, 1, 1), at(-1, 1, 1)],
			[at(1, -1, -1), at(1, -1, 1), at(1, 1, 1), at(1, 1, -1)],
			[at(-1, -1, -1), at(-1, -1, 1), at(-1, 1, 1), at(-1, 1, -1)],
		] as Vec3[][]) {
			s.poly([a as Vec3, b as Vec3, c as Vec3, d as Vec3], { fill, shade: true });
		}
	};
	box(X0 - 0.12, 0.12, 0.1, GAP + 0.08, "--muted");
	if (r >= OPEN) {
		return;
	}
	s.tube(
		[
			[X1, 0, -GAP],
			[X1, 0, GAP],
		],
		0.028,
		{ fill: "--muted" },
	);
	if (r > 0) {
		box(X1, 0.05, 0.05, GAP * 0.55, "--warn");
	}
}

/**
 * The still frame (print, reduced motion) shows the pulse out and the pulse back at once: the arriving wave at STILL_OUT and the
 * returning one at STILL_BACK, each with its arrow.
 */
const STILL_OUT = 0.42;
const STILL_BACK = 1.5;

/** Where along the line a wave's weight sits, and how much of it there is. */
function centre(f: (u: number) => number): [number, number] {
	let [sum, moment] = [0, 0];
	for (let i = 0; i <= 100; i++) {
		const a = Math.abs(f(i / 100));
		sum += a;
		moment += (a * i) / 100;
	}
	return [sum ? moment / sum : 0, sum / 100];
}

/**
 * The arriving wave at time `out` as a sheet in --info, the returning one at `back` in --ok, each with an arrow on the floor in
 * front of the line pointing the way it runs, and (one time) their sum, what the line holds, as the ink edge.
 */
function waveParts(s: ReturnType<typeof scene>, [out, back]: [number, number], gl: number) {
	const parts: [(u: number) => number, string, number][] = [
		[(u) => waves(u, out, { gl }).forward, "--info", 1],
		[(u) => waves(u, back, { gl }).backward, "--ok", -1],
	];
	for (const [f, tone, way] of parts) {
		sheet(s, f, `${tone}-soft`);
		for (const run of edge(0, 1, f)) {
			s.line(run, { color: tone, width: 1.25 });
		}
		const [u, mass] = centre(f);
		if (mass > 0.02) {
			const x = wx(u);
			s.arrow([x - way * 0.22, 0, GAP + 0.32], [x + way * 0.22, 0, GAP + 0.32], {
				color: tone,
				width: 1.75,
			});
		}
	}
	if (out === back) {
		for (const run of edge(0, 1, (u) => waves(u, out, { gl }).total)) {
			s.line(run, { color: "--ink", width: 1.75 });
		}
	}
}

export function cableDraw(v: SimView, c: Cable, p: SimValues) {
	const r = p.load ?? 0;
	const gl = gamma(r);
	const s = view3d(v);
	for (const z of [-GAP, GAP]) {
		// In short pieces, so each sorts with the part of the sheet beside it.
		const path = Array.from({ length: 25 }, (_, i): Vec3 => [wx(i / 24), 0, z]);
		s.tube(path, 0.04, { fill: "--muted", sides: 10 });
		// A tube is open at its ends: a disc closes each.
		for (const x of [X0, X1]) {
			const [, y0] = s.point([x, 0, z]);
			const [, y1] = s.point([x, 0.04, z]);
			s.dot([x, 0, z], Math.abs(y1 - y0), { fill: "--muted" });
		}
	}
	ends(s, r);
	waveParts(s, v.still ? [STILL_OUT, STILL_BACK] : [c.t, c.t], gl);
	rail(s, r, gl, v.w < 600);
	s.label("source", [X0 - 0.12, -0.3, GAP + 0.1], { color: "--muted" });
	s.flush();
}

/** The rail: a tick per load, the loads named small beside it, and the one chosen named in ink with its Γ. */
function rail(s: ReturnType<typeof scene>, r: number, gl: number, small: boolean) {
	s.line(RAIL, { color: "--rule-strong", width: 1 });
	const chosen = Math.max(0, LOADS.indexOf(r));
	LOADS.forEach((load, i) => {
		const y = railY(i);
		s.line(
			[
				[RAIL_X - 0.06, y, 0],
				[RAIL_X + 0.06, y, 0],
			],
			{ color: "--rule-strong", width: 1 },
		);
		// A phone names only the ends, right of the rail as the chosen load is (left of it, short would run into the cable's
		// end), and not beside the chosen load's two lines: seven names a few pixels apart would run together.
		const end = i === 0 || i === LOADS.length - 1;
		if (!small && i !== chosen) {
			s.label(loadName(load), [RAIL_X, y, 0], {
				align: "right",
				color: "--muted",
				size: 12,
				offset: [-12, 0],
			});
		} else if (small && end && Math.abs(i - chosen) > 1) {
			s.label(loadName(load), [RAIL_X, y, 0], {
				align: "left",
				color: "--muted",
				size: 12,
				offset: [14, 0],
			});
		}
	});
	const y = railY(chosen);
	s.label(loadName(r), [RAIL_X, y, 0], { align: "left", size: 14, offset: [20, -9] });
	s.label(`Γ ${signed(gl)}`, [RAIL_X, y, 0], {
		align: "left",
		offset: [20, 9],
		color: "--accent",
		size: 14,
	});
}

/** The load knob: on the rail above the line's end, its place the load's row. */
export function cableKnobs(_c: Cable, _p: SimValues, v: SimView): SimHandle[] {
	const s = view3d(v);
	const [x0, y0] = s.point(RAIL[0]);
	const [x1, y1] = s.point(RAIL[1]);
	return [{ param: "load", rail: [x0, y0, x1, y1] }];
}
