"use client";
/* The opening figure: the square wave's sine amplitudes below, the sum of the kept ones above. The cut is a knob on the amplitudes'
   baseline: drag it right to keep more harmonics, and the ringing beside each jump squeezes in while its first peak stays near
   the limit. */
import type { SimHandle, SimValues, SimView } from "kit";
import { coef, fixed, LIMIT, partial, peak } from "./fourier.ts";
import { line, text } from "./pen.ts";

/** The terms the cut can keep, 1 to MAX: harmonics 1, 3, …, 2·MAX − 1. */
const MAX = 40;
export const TERMS = Array.from({ length: MAX }, (_, i) => i + 1);
export const TERM_TEXTS = TERMS.map((k) => `${k} ${k === 1 ? "term" : "terms"}`);

export const cutReadout = (_s: unknown, p: SimValues) => `peak ${fixed(peak(p.terms ?? 1))}`;

/** The wave's reach up and down, and the amplitudes' tallest, b1. */
const RANGE = 1.45;
const B1 = coef(1);

/** Where the two panels sit, in CSS px: the sum's from top to mid (its 0 at y0), the amplitudes' baseline at base. */
interface Frame {
	x0: number;
	x1: number;
	y0: number;
	ky: number;
	base: number;
	kb: number;
	small: boolean;
}

function frame(v: SimView): Frame {
	const small = v.w < 600;
	const x0 = small ? 18 : 40;
	const x1 = v.w - (small ? 40 : 64);
	const top = 34;
	const bars = v.h * (small ? 0.24 : 0.26);
	const base = v.h - 32;
	const mid = base - bars - (small ? 24 : 36);
	const ky = (mid - top) / (2 * RANGE);
	return { x0, x1, y0: top + RANGE * ky, ky, base, kb: (bars - 8) / B1, small };
}

/** Screen x of the wave's x in [−π, π], and of harmonic n on the amplitudes' axis (n from 1 to 2·MAX). */
const waveX = (f: Frame, x: number) => f.x0 + ((x + Math.PI) / (2 * Math.PI)) * (f.x1 - f.x0);
const harmonicX = (f: Frame, n: number) => f.x0 + ((n - 0.5) / (2 * MAX)) * (f.x1 - f.x0);

/** The square wave, its k-term sum and the limit of the first peak. */
function wave(v: SimView, f: Frame, k: number) {
	const y = (s: number) => f.y0 - s * f.ky;
	line(
		v,
		[
			[f.x0, y(0)],
			[f.x1, y(0)],
		],
		"--rule",
	);
	line(
		v,
		[
			[waveX(f, -Math.PI), y(-1)],
			[waveX(f, 0), y(-1)],
			[waveX(f, 0), y(1)],
			[waveX(f, Math.PI), y(1)],
		],
		"--muted",
		1.25,
	);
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
	// Enough samples that a thousand-pixel line of 79 harmonics stays smooth.
	const n = Math.round((f.x1 - f.x0) * 2);
	const pts = Array.from({ length: n + 1 }, (_, i): [number, number] => {
		const x = -Math.PI + (2 * Math.PI * i) / n;
		return [waveX(f, x), y(partial(k, x))];
	});
	line(v, pts, "--accent", 2);
	// The first peak right of the jump, where the readout's number is measured.
	const px = waveX(f, Math.PI / (2 * k));
	const py = y(peak(k));
	v.ctx.fillStyle = v.theme.color("--accent");
	v.ctx.beginPath();
	v.ctx.arc(px, py, 3.5, 0, 2 * Math.PI);
	v.ctx.fill();
}

/** The amplitudes b_n, odd n only, those kept in accent and the tail cut off faint. */
function amplitudes(v: SimView, f: Frame, k: number) {
	line(
		v,
		[
			[f.x0, f.base],
			[f.x1, f.base],
		],
		"--rule-strong",
	);
	for (let n = 1; n < 2 * MAX; n += 2) {
		const x = harmonicX(f, n);
		const kept = n <= 2 * k - 1;
		line(
			v,
			[
				[x, f.base],
				[x, f.base - coef(n) * f.kb],
			],
			kept ? "--accent" : "--rule-strong",
			f.small ? 1.5 : 2,
		);
	}
	const cut = harmonicX(f, 2 * k);
	line(
		v,
		[
			[cut, f.base - B1 * f.kb],
			[cut, f.base],
		],
		"--ink",
		1,
		[2, 3],
	);
	// Over the middle of the panel, clear of b1 and of the cut at its ends; the halo carries it over the cut between.
	text(v, "sine amplitudes, harmonic 1 to 79", (f.x0 + f.x1) / 2, f.base - B1 * f.kb + 6, {
		color: "--muted",
		size: 12,
		align: "center",
	});
}

export function cutDraw(v: SimView, _s: unknown, p: SimValues) {
	const f = frame(v);
	const k = p.terms ?? 1;
	wave(v, f, k);
	amplitudes(v, f, k);
}

/** The cut: a knob on the amplitudes' baseline between the last harmonic kept and the next. */
export function cutKnobs(_s: unknown, _p: SimValues, v: SimView): SimHandle[] {
	const f = frame(v);
	return [
		{
			param: "terms",
			rail: [harmonicX(f, 2), f.base, harmonicX(f, 2 * MAX), f.base],
			tone: "accent",
		},
	];
}
