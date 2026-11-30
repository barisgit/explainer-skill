"use client";
/* The sum and its terms in 3D line art: each odd harmonic a sine standing at its own depth, the frequency axis going back, and the
   k-term sum in front of them over the square wave. Seen from the front (yaw 0) the sines lie over the sum they add up to: the
   time domain. Seen from the side (yaw 90) each sine is edge-on, and the stems at the time axis's right end read as the
   amplitudes, harmonic 1 on the left: the frequency domain, the opening's lower panel. Drawn orthographic, so both views are exact
   and the terms knob's rail along the frequency axis stays straight on screen. */
import { type Camera, type SimHandle, type SimValues, type SimView, scene, type Vec3 } from "kit";
import { coef, fixed, partial, peak } from "./fourier.ts";

/** The terms drawn: harmonics 1, 3, …, 2·K − 1. */
const K = 8;
export const STACK_TERMS = Array.from({ length: K }, (_, i) => i + 1);
export const STACK_TEXTS = STACK_TERMS.map((k) => `${k} ${k === 1 ? "term" : "terms"}`);

export const stackReadout = (_s: unknown, p: SimValues) => {
	const k = p.terms ?? 1;
	return `${k} ${k === 1 ? "term" : "terms"} · peak ${fixed(peak(k))}`;
};

/** World units: the wave's x in [−π, π] spans X0 to X1, a value of 1 stands A tall, harmonic i sits DZ further back. */
const X0 = -2;
const X1 = 2;
const A = 0.85;
const DZ = 0.42;
/** The sum and the square wave stand this far in front of harmonic 1. */
const SUM_Z = 0.62;
/** Where the axes' arrows end: x past the waves' right end, frequency past the last harmonic. */
const X_TIP = X1 + 0.45;
const BACK = -(K - 1) * DZ;
const Z_TIP = BACK - 0.55;

/** The radius of the dot the terms knob rings. */
const KNOB_R = 4;

const wx = (x: number) => X0 + ((x + Math.PI) / (2 * Math.PI)) * (X1 - X0);
const zOf = (i: number) => -i * DZ;

/**
 * The extremes of all the figure draws, at every number of terms: the front layer's (the square wave's ends, one term's crests at
 * ±π/2, the overshoot beside the jump), each harmonic's ends at ±b_n, and the axes' tips. The fit keeps them in the canvas as
 * the reader turns it.
 */
const HOLD: Vec3[] = [
	[X0, -A, SUM_Z],
	[X1, A, SUM_Z],
	[wx(-Math.PI / 2), -coef(1) * A, SUM_Z],
	[wx(Math.PI / 2), coef(1) * A, SUM_Z],
	[wx(0), -1.2 * A, SUM_Z],
	[wx(0), 1.2 * A, SUM_Z],
	...STACK_TERMS.flatMap((k) =>
		[X0, X1].flatMap((x): Vec3[] => [
			[x, coef(2 * k - 1) * A, zOf(k - 1)],
			[x, -coef(2 * k - 1) * A, zOf(k - 1)],
		]),
	),
	[X_TIP, 0, SUM_Z],
	[X1, 0, Z_TIP],
];

/** The authored camera, the still frame: halfway between the front (yaw 0, time) and the side (yaw 90, frequency). */
export const STACK_CAMERA: Camera = { yaw: 42, pitch: 18 };

function view3d(v: SimView) {
	const narrow = v.w < 500;
	return scene(
		v,
		{ ...(v.camera ?? STACK_CAMERA), distance: Infinity },
		{ fit: HOLD, fade: 0.6, margin: [narrow ? 34 : 40, narrow ? 34 : 60, 18, narrow ? 40 : 44] },
	);
}

/** A curve over the whole period at depth z, n samples. */
function curve(f: (x: number) => number, z: number, n: number): Vec3[] {
	return Array.from({ length: n + 1 }, (_, i): Vec3 => {
		const x = -Math.PI + (2 * Math.PI * i) / n;
		return [wx(x), f(x) * A, z];
	});
}

/**
 * How much of each family the camera sees face on, 0 to 1: the waves stand in x–y planes and the stems in the y–z plane, so a
 * family turned edge-on, where it would collapse into one line over the other's picture, fades out: gone within 6° of edge-on,
 * whole from 24°.
 */
interface Seen {
	time: number;
	freq: number;
	/** A harmonic's number is written every this many harmonics, so the numbers never run together; 0 writes none. */
	every: number;
}

function seen(s: ReturnType<typeof scene>, cam: Camera): Seen {
	const rad = Math.PI / 180;
	// Pitch alone (seen from above) only dims both, since neither then lies over the other.
	const above = 0.25 + 0.75 * Math.min(1, Math.cos(cam.pitch * rad) / 0.3);
	const face = (c: number) => above * Math.min(1, Math.max(0, (Math.abs(c) - 0.1) / 0.3));
	return {
		time: face(Math.cos(cam.yaw * rad)),
		freq: face(Math.sin(cam.yaw * rad)),
		every: numbering(s),
	};
}

/** Harmonic i (n = 2i + 1): its baseline, its sine, and its stem at the right end, kept ones in ink and accent, the rest faint. */
function harmonic(
	s: ReturnType<typeof scene>,
	i: number,
	kept: boolean,
	{ time, freq, every }: Seen,
) {
	const n = 2 * i + 1;
	const b = coef(n);
	const z = zOf(i);
	s.line(
		[
			[X0, 0, z],
			[X1, 0, z],
		],
		{ color: "--rule", width: 1 },
	);
	// A family faded out is left out: hundreds of faint segments edge-on, one over another, would add up to a solid line.
	if (time > 0.02) {
		s.line(
			curve((x) => b * Math.sin(n * x), z, 40 * n + 40),
			kept
				? { color: "--ink", width: 1.1, alpha: 0.8 * time }
				: { color: "--rule-strong", width: 1, alpha: time },
		);
	}
	const top: Vec3 = [X1, b * A, z];
	if (freq > 0.02) {
		s.line([[X1, 0, z], top], {
			color: kept ? "--accent" : "--rule-strong",
			width: 2.25,
			alpha: freq,
		});
		s.dot(top, 3, { fill: kept ? "--accent" : "--rule-strong", alpha: freq });
	}
	if (every && i % every === 0) {
		s.label(String(n), top, { color: kept ? "--ink" : "--muted", size: 12, offset: [0, -11] });
	}
}

/** How often a harmonic's number fits: every harmonic when their stems stand 22 px apart, none when the axis points at the reader. */
function numbering(s: ReturnType<typeof scene>): number {
	const [x0, y0] = s.point([X1, 0, zOf(0)]);
	const [x1, y1] = s.point([X1, 0, zOf(1)]);
	const gap = Math.hypot(x1 - x0, y1 - y0);
	return gap < 5 ? 0 : Math.ceil(22 / gap);
}

export function stackDraw(v: SimView, _s: unknown, p: SimValues) {
	const k = p.terms ?? 1;
	const s = view3d(v);
	const look = seen(s, v.camera ?? STACK_CAMERA);
	for (let i = K - 1; i >= 0; i--) {
		harmonic(s, i, i < k, look);
	}
	// The axes, each left out where it points at the reader: x along the sum's baseline, frequency along the stems' feet, going back.
	if (look.time > 0.3) {
		s.arrow([X0, 0, SUM_Z], [X_TIP, 0, SUM_Z], { color: "--muted", width: 1 });
		s.label("x", [X_TIP, 0, SUM_Z], { color: "--muted", align: "left", offset: [6, 0] });
	}
	if (look.freq > 0.3) {
		s.arrow([X1, 0, SUM_Z], [X1, 0, Z_TIP], { color: "--muted", width: 1 });
		s.label("frequency", [X1, 0, Z_TIP], { color: "--muted", offset: [0, 16] });
	}
	if (look.time > 0.02) {
		// The square wave dashed under the sum, which stands in front in the accent.
		s.line(
			[
				[X0, -A, SUM_Z],
				[wx(0), -A, SUM_Z],
				[wx(0), A, SUM_Z],
				[X1, A, SUM_Z],
			],
			{ color: "--muted", width: 1, dash: [3, 4], alpha: look.time },
		);
		s.line(
			curve((x) => partial(k, x), SUM_Z, 700),
			{ color: "--accent", width: 2.25, alpha: look.time },
		);
	}
	// The knob's foot: the last harmonic kept, where the terms knob rings it.
	s.dot([X1, 0, zOf(k - 1)], KNOB_R, { fill: "--accent" });
	if (look.time > 0.5) {
		s.label("sum", [X0, 0, SUM_Z], { color: "--accent", align: "right", offset: [-8, 0] });
	}
	s.flush();
}

/** The terms knob: on a rail along the frequency axis at the stems' feet, at the last harmonic kept. */
export function stackKnobs(_s: unknown, _p: SimValues, v: SimView): SimHandle[] {
	const s = view3d(v);
	const [x0, y0] = s.point([X1, 0, zOf(0)]);
	const [x1, y1] = s.point([X1, 0, zOf(K - 1)]);
	return [{ param: "terms", rail: [x0, y0, x1, y1], tone: "accent", r: KNOB_R }];
}
