"use client";
/* The opening figure: a two-wire line seen from above and to the side, its voltage standing on it as a sheet between the wires,
   orange where it is positive and blue where it is negative. A pulse runs to the load and back. The load is a knob on a rail
   above the line's end, a tick per load. */
import { type Camera, type SimHandle, type SimValues, type SimView, scene, type Vec3 } from "kit";
import { gamma, LOADS, loadName, OPEN, signed, WIDTH, waves } from "./model.ts";

type Cable = { t: number };

/** One loop: the pulse launched, there, back and gone, in T. */
export const CABLE_LOOP = 2 + WIDTH + 0.2;
const LEAD = 0.1;

export const cableAt = (t: number): Cable => ({ t: t - LEAD });

/** The line in world units: source at X0, load at X1; the wires at ±GAP in z. */
const X0 = -2.4;
const X1 = 2.4;
const GAP = 0.2;
/** How tall a volt of V+ stands. */
const RISE = 0.7;

/** World x at line position u (0 at the source, 1 at the load). */
const wx = (u: number) => X0 + u * (X1 - X0);

/** The rail the load knob rides: straight up from the load's end, from short at the bottom to open at the top. */
const RAIL: [Vec3, Vec3] = [
	[X1, 0.35, 0],
	[X1, 1.3, 0],
];
const railY = (i: number) => RAIL[0][1] + ((RAIL[1][1] - RAIL[0][1]) * i) / (LOADS.length - 1);

/** What the frame must hold: the line's ends, the sheet's reach up and down, the rail and its names. */
const HOLD: Vec3[] = [
	[X0 - 0.5, -RISE, GAP],
	[X0 - 0.3, RISE, 0],
	[X1 + 0.2, -RISE, 0],
	[X1 + 0.2, RAIL[1][1] + 0.1, 0],
	[X1 - 0.5, RAIL[1][1] + 0.1, 0],
];

/** The camera and shift that fit HOLD in a w by h canvas, the load nearer the reader; a phone's taller box looks more from above. */
function framing(v: SimView): { cam: Camera; dx: number; dy: number } {
	const tall = v.h / v.w > 0.7;
	const base: Camera = { yaw: tall ? 42 : 34, pitch: tall ? 28 : 22, zoom: 1, distance: 8 };
	const pts = HOLD.map((p) => scene(v, base).point(p));
	const xs = pts.map((p) => p[0]);
	const ys = pts.map((p) => p[1]);
	const [l, r, t, b] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
	const m = 16;
	const right = 64; // the chosen load's name and Γ, beside the rail
	const zoom = Math.min((v.w - 2 * m - right) / (r - l), (v.h - 2 * m) / (b - t));
	// Zoom scales about the canvas centre, so the box's centre moves by the same factor.
	return {
		cam: { ...base, zoom },
		dx: v.w / 2 - right / 2 - (v.w / 2 + ((l + r) / 2 - v.w / 2) * zoom),
		dy: v.h / 2 - (v.h / 2 + ((t + b) / 2 - v.h / 2) * zoom),
	};
}

/** The sheet of voltage f along the line from u0 to u1, a quad per sample, coloured by sign; `ghost` draws only its edge. */
function sheet(s: ReturnType<typeof scene>, f: (u: number) => number, u0: number, u1: number) {
	const n = Math.round((u1 - u0) * 140);
	for (let i = 0; i < n; i++) {
		const a = u0 + ((u1 - u0) * i) / n;
		const b = u0 + ((u1 - u0) * (i + 1)) / n;
		const va = f(a);
		const vb = f(b);
		if (Math.abs(va) + Math.abs(vb) > 0.004) {
			const fill = va + vb >= 0 ? "--accent" : "--info";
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

/** A curve over the line from u0 to u1 at height f(u), as one polyline (a line per run where f is not 0 when `only`). */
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

export function cableDraw(v: SimView, c: Cable, p: SimValues) {
	const r = p.load ?? 0;
	const gl = gamma(r);
	const { cam, dx, dy } = framing(v);
	const s = scene(v, cam);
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
	const total = (u: number) => waves(u, c.t, { gl }).total;
	sheet(s, total, 0, 1);
	for (const run of edge(0, 1, total)) {
		s.line(run, { color: "--ink", width: 1.5 });
	}
	rail(s, r, gl, v.w < 600);
	s.label("source", [X0 - 0.12, -0.3, GAP + 0.1], { color: "--muted" });
	v.ctx.save();
	v.ctx.translate(dx, dy);
	s.flush();
	v.ctx.restore();
}

/** The rail: a tick per load, the loads named small beside it, and the one chosen named in ink with its Γ. */
function rail(s: ReturnType<typeof scene>, r: number, gl: number, small: boolean) {
	s.line(RAIL, { color: "--rule-strong", width: 1 });
	const chosen = Math.max(0, LOADS.indexOf(r));
	LOADS.forEach((load, i) => {
		const y = railY(i);
		s.line(
			[
				[X1 - 0.06, y, 0],
				[X1 + 0.06, y, 0],
			],
			{ color: "--rule-strong", width: 1 },
		);
		// A phone names only the ends: seven names a few pixels apart would run together.
		if (i !== chosen && (!small || i === 0 || i === LOADS.length - 1)) {
			s.label(loadName(load), [X1, y, 0], {
				align: "right",
				color: "--muted",
				size: 12,
				offset: [-12, 0],
			});
		}
	});
	const y = railY(chosen);
	s.label(loadName(r), [X1, y, 0], { align: "left", size: 14, offset: [20, -9] });
	s.label(`Γ ${signed(gl)}`, [X1, y, 0], {
		align: "left",
		offset: [20, 9],
		color: gl > 0 ? "--accent" : gl < 0 ? "--info" : "--muted",
		size: 14,
	});
}

/** The load knob: on the rail above the line's end, its place the load's row. */
export function cableKnobs(_c: Cable, _p: SimValues, v: SimView): SimHandle[] {
	const { cam, dx, dy } = framing(v);
	const s = scene(v, cam);
	const [x0, y0] = s.point(RAIL[0]);
	const [x1, y1] = s.point(RAIL[1]);
	return [{ param: "load", rail: [x0 + dx, y0 + dy, x1 + dx, y1 + dy] }];
}
