"use client";
/* The opening figure: SDA let go and pulled up through the chosen resistor, timed from where it passes 0.3 VDD, as the I²C
   specification times it. The knob is where the line reaches 0.7 VDD, on a rail with a stop per E12 value: drag the edge left
   past the 400 kHz limit. The resistors found on the board stay as a faint line. */
import type { SimHandle, SimValues, SimView } from "kit";
import {
	CB,
	E12,
	FAST_TR,
	FOUND,
	K,
	MIN_SINK_R,
	ns,
	ohms,
	STANDARD_TR,
	T_LOW,
	verdict,
} from "./bus.ts";

/** The time axis, in ns from 0.3 VDD: a little before, to show the release, and past 100 kHz's 1000 ns. */
const T0 = -140;
const T1 = 1100;

export const RESISTORS = E12;
export const RESISTOR_TEXTS = E12.map(ohms);

export const riseReadout = (_s: unknown, p: SimValues) => {
	const r = p.r ?? FOUND;
	return `${ohms(r)}: ${ns(K * r * CB)} ns`;
};

interface Frame {
	x0: number;
	x1: number;
	y0: number;
	y1: number;
	small: boolean;
}

function frame(v: SimView): Frame {
	const small = v.w < 600;
	return {
		x0: small ? 44 : 64,
		x1: v.w - (small ? 16 : 24),
		// A phone's limits are named under the readout and its Reset, which reach across them.
		y0: small ? 90 : 52,
		y1: v.h - (small ? 32 : 60),
		small,
	};
}

const tx = (f: Frame, t: number) => f.x0 + ((t - T0) / (T1 - T0)) * (f.x1 - f.x0);
const vy = (f: Frame, v: number) => f.y1 - v * (f.y1 - f.y0);

/** SDA, as a fraction of VDD, t ns after it passed 0.3 VDD through r: 0 before it was let go. */
function sda(r: number, t: number): number {
	const tau = r * CB * 1e9;
	const since = t / tau + T_LOW;
	return since < 0 ? 0 : 1 - Math.exp(-since);
}

function text(
	v: SimView,
	words: string,
	x: number,
	y: number,
	style: { color?: string; align?: CanvasTextAlign; size?: number; weight?: number } = {},
) {
	const { ctx, theme } = v;
	ctx.save();
	ctx.font = `${style.weight ?? 400} ${style.size ?? 13}px ${theme.font}`;
	ctx.textAlign = style.align ?? "left";
	ctx.textBaseline = "middle";
	ctx.lineJoin = "round";
	ctx.lineWidth = 4;
	ctx.strokeStyle = theme.color("--bg");
	ctx.strokeText(words, x, y);
	ctx.fillStyle = theme.color(style.color ?? "--ink");
	ctx.fillText(words, x, y);
	ctx.restore();
}

function line(v: SimView, pts: [number, number][], color: string, width = 1, dash: number[] = []) {
	const { ctx, theme } = v;
	ctx.save();
	ctx.strokeStyle = theme.color(color);
	ctx.lineWidth = width;
	ctx.lineJoin = "round";
	ctx.lineCap = "round";
	ctx.setLineDash(dash);
	ctx.beginPath();
	for (const [i, [x, y]] of pts.entries()) {
		if (i) {
			ctx.lineTo(x, y);
		} else {
			ctx.moveTo(x, y);
		}
	}
	ctx.stroke();
	ctx.restore();
}

/** Rise time through r, in ns (not rounded: where its knob stop is). */
const riseNs = (r: number) => K * r * CB * 1e9;

/** SDA through r from `from` to `to` ns, as canvas points. */
const trace = (f: Frame, r: number, from: number, to: number): [number, number][] => {
	const n = Math.max(2, Math.round((tx(f, to) - tx(f, from)) / 2));
	return Array.from({ length: n + 1 }, (_, i) => {
		const t = from + ((to - from) * i) / n;
		return [tx(f, t), vy(f, sda(r, t))];
	});
};

/** The levels: 0 and VDD, and the thresholds the rise is timed between, dashed. */
function levels(v: SimView, f: Frame) {
	for (const [level, name] of [
		[0, "0"],
		[0.3, "0.3"],
		[0.7, "0.7"],
		[1, "VDD"],
	] as const) {
		const timed = level === 0.3 || level === 0.7;
		const y = vy(f, level);
		line(
			v,
			[
				[f.x0, y],
				[f.x1, y],
			],
			timed ? "--rule-strong" : "--rule",
			1,
			timed ? [3, 4] : [],
		);
		text(v, name, f.x0 - 8, y, { color: "--muted", size: 12, align: "right" });
	}
	line(
		v,
		[
			[tx(f, 0), vy(f, 0)],
			[tx(f, 0), vy(f, 0) + 4],
		],
		"--rule-strong",
	);
	text(v, "0 ns", tx(f, 0), vy(f, 0) + 16, { color: "--muted", size: 12, align: "center" });
}

/** The two modes' limits on the rise time, named above the plot (on two lines on a phone). */
function limits(v: SimView, f: Frame) {
	for (const [t, mode] of [
		[FAST_TR, "400 kHz"],
		[STANDARD_TR, "100 kHz"],
	] as const) {
		const x = tx(f, t);
		const align = t > 900 ? "right" : "center";
		line(
			v,
			[
				[x, vy(f, 1) - 14],
				[x, vy(f, 0)],
			],
			"--ink",
			1,
			[2, 3],
		);
		text(v, f.small ? `${t} ns` : `${mode}: ${t} ns`, x, vy(f, 1) - 26, { size: 12, align });
		if (f.small) {
			text(v, mode, x, vy(f, 1) - 42, { size: 12, color: "--muted", align });
		}
	}
}

/** A tick per E12 value where its edge crosses 0.7 VDD, the knob's stops: green where it fits 400 kHz, red where it is too strong
    for a pin's guaranteed 3 mA, grey where too slow. */
const TICK = { strong: "--bad", fits: "--ok", slow: "--rule-strong" };

function stops(v: SimView, f: Frame, r: number) {
	const y = vy(f, 0.7);
	for (const value of E12) {
		const x = tx(f, riseNs(value));
		line(
			v,
			[
				[x, y + 3],
				[x, y + 8],
			],
			TICK[verdict(value)],
			1.5,
		);
	}
	// Named while the knob is elsewhere: on it, its own words say so. A phone has no room left of the first tick.
	if (f.small || r < MIN_SINK_R) {
		return;
	}
	text(v, "over 3 mA", tx(f, riseNs(E12[0] ?? 0)) - 4, y + 18, {
		color: "--bad",
		size: 12,
		align: "right",
	});
}

export function riseDraw(v: SimView, _s: unknown, p: SimValues) {
	const f = frame(v);
	const r = p.r ?? FOUND;
	levels(v, f);
	limits(v, f);
	stops(v, f, r);
	if (r !== FOUND) {
		line(v, trace(f, FOUND, T0, T1), "--rule-strong", 1.5);
		// Under its line, short of the 100 kHz limit.
		const t = 680;
		text(v, `${ohms(FOUND)} as found`, tx(f, STANDARD_TR) - 8, vy(f, sda(FOUND, t)) + 24, {
			color: "--muted",
			size: 12,
			align: "right",
		});
	}
	const tr = riseNs(r);
	line(v, trace(f, r, T0, T1), "--accent", 1.5);
	line(v, trace(f, r, 0, tr), "--accent", 3.5);
	const fate = verdict(r);
	const spot = fateSpot(v, f, tx(f, tr), FATE[f.small ? "short" : "full"][fate]);
	text(v, spot.words, spot.x, vy(f, 0.7) + spot.dy, {
		...FATE_TEXT,
		color: fate === "fits" ? "--ok" : "--bad",
	});
}

/** What the knob's words say of a value; a phone's limit is named above its line, so there they are short. */
const FATE = {
	full: { slow: "too slow for 400 kHz", strong: "over a pin's 3 mA", fits: "fits 400 kHz" },
	short: { slow: "too slow", strong: "over 3 mA", fits: "fits" },
};
const FATE_TEXT = { size: 13, weight: 500 };

/**
 * Where the words start, beside the knob on the side away from the trace: above the line to the left of it, or below to the
 * right. Never across the 400 kHz limit: they start past it where it would cross them.
 */
function fateSpot(v: SimView, f: Frame, knobX: number, words: string) {
	v.ctx.save();
	v.ctx.font = `${FATE_TEXT.weight} ${FATE_TEXT.size}px ${v.theme.font}`;
	const width = v.ctx.measureText(words).width;
	v.ctx.restore();
	const limit = tx(f, FAST_TR);
	const left = Math.max(knobX - 20 - width, limit + 8);
	if (left + width <= knobX + 20) {
		return { words, x: left, dy: -20 };
	}
	const right = knobX + 20;
	const crossed = right - 8 < limit && limit < right + width + 8;
	return { words, x: crossed ? limit + 8 : right, dy: 20 };
}

/** The knob: where SDA reaches 0.7 VDD, a stop per E12 value at its rise time. */
export function riseKnobs(_s: unknown, _p: SimValues, v: SimView): SimHandle[] {
	const f = frame(v);
	const y = vy(f, 0.7);
	const at = E12.map((r) => (tx(f, riseNs(r)) - tx(f, 0)) / (tx(f, T1) - tx(f, 0)));
	return [{ param: "r", rail: [tx(f, 0), y, tx(f, T1), y], stops: at, tone: "accent" }];
}
