"use client";
/* "More terms": the sum near the jump with x counted in half-widths π/k, so the ringing keeps one place and only its shape can
   change. Time adds terms, 1 to 1000 on a log scale: Play runs them in, and a knob on the terms axis under the plot scrubs. */
import type { SimHandle, SimValues, SimView } from "kit";
import { fixed, LIMIT, partial, peak, referenceWave, WINDOW } from "./fourier.ts";
import { line, text } from "./pen.ts";

/** One loop: log10 of the terms runs from 0 to 3; the still frame is a thousand terms. */
const TOP = 3;
export const ZOOM_LOOP = TOP;
export const ZOOM_STILL = TOP - 1e-4;

type Zoom = { k: number };

export const zoomAt = (t: number): Zoom => ({ k: Math.round(10 ** t) });
export const zoomReadout = (s: Zoom) =>
	`${s.k} ${s.k === 1 ? "term" : "terms"}: peak ${fixed(peak(s.k))}`;

interface Frame {
	x0: number;
	x1: number;
	y0: number;
	ky: number;
	axis: number;
	small: boolean;
}

function frame(v: SimView): Frame {
	const small = v.w < 600;
	const x0 = small ? 18 : 40;
	const x1 = v.w - (small ? 40 : 64);
	const top = 40;
	// On the centre line of Play and Reset: 28 px up with a mouse, 30 px on a touch screen.
	const axis = v.h - 29;
	const bottom = axis - (small ? 46 : 56);
	const ky = (bottom - top) / 3;
	return { x0, x1, y0: top + 1.5 * ky, ky, axis, small };
}

const ux = (f: Frame, u: number) => f.x0 + ((u + WINDOW) / (2 * WINDOW)) * (f.x1 - f.x0);
/** The terms axis: log10 k from 0 to 3 across the same width, starting right of Play and Reset. */
const kx = (f: Frame, k: number) => {
	const a = f.x0 + 96;
	return a + (Math.log10(k) / TOP) * (f.x1 - a);
};

export function zoomDraw(v: SimView, s: Zoom, _p: SimValues) {
	const f = frame(v);
	const y = (n: number) => f.y0 - n * f.ky;
	line(
		v,
		[
			[f.x0, y(0)],
			[f.x1, y(0)],
		],
		"--rule",
	);
	const wave = referenceWave(s.k).map(([u, level]): [number, number] => [ux(f, u), y(level)]);
	line(v, wave, "--muted", 1.25);
	line(
		v,
		[
			[f.x0, y(LIMIT)],
			[f.x1, y(LIMIT)],
		],
		"--muted",
		1,
		[3, 4],
	);
	text(v, fixed(LIMIT), f.x1 + 6, y(LIMIT), { color: "--muted", size: 12 });
	text(v, "1", f.x1 + 6, y(1), { color: "--muted", size: 12 });
	const n = Math.round((f.x1 - f.x0) * 1.5);
	const pts = Array.from({ length: n + 1 }, (_, i): [number, number] => {
		const u = -WINDOW + (2 * WINDOW * i) / n;
		return [ux(f, u), y(partial(s.k, (u * Math.PI) / s.k))];
	});
	line(v, pts, "--accent", 2);
	for (const u of [-2, -1, 1, 2]) {
		text(
			v,
			`${u > 0 ? "" : "−"}${Math.abs(u) === 1 ? "" : Math.abs(u)}π/k`,
			ux(f, u),
			y(-1.5) + 4,
			{
				color: "--muted",
				size: 12,
				align: "center",
			},
		);
	}
	terms(v, f);
}

/** The terms axis the time knob rides: a tick at 1, 10, 100 and 1000. */
function terms(v: SimView, f: Frame) {
	line(
		v,
		[
			[kx(f, 1), f.axis],
			[kx(f, 1000), f.axis],
		],
		"--rule-strong",
	);
	for (const k of [1, 10, 100, 1000]) {
		line(
			v,
			[
				[kx(f, k), f.axis - 4],
				[kx(f, k), f.axis + 4],
			],
			"--rule-strong",
		);
		text(v, String(k), kx(f, k), f.axis + 24, { color: "--muted", size: 12, align: "center" });
	}
	text(v, "terms", kx(f, 1), f.axis - 16, { color: "--muted", size: 12 });
}

/** The time knob on the terms axis: where log10 k is. */
export function zoomKnobs(_s: Zoom, _p: SimValues, v: SimView): SimHandle[] {
	const f = frame(v);
	return [
		{ time: true, rail: [kx(f, 1), f.axis, kx(f, 1000), f.axis], label: "Terms", tone: "accent" },
	];
}
