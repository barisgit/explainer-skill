"use client";
/* A probe on the line and the oscilloscope it feeds. Above, the line drawn flat, its voltage a thin ink line standing on the
   wires' midline over faint tints of the wave going out (info) and the wave coming back (ok); a probe rides a rail under it.
   Below, the voltage at the probe over the whole loop: the future faint (time is closed form, so it is known), what has
   happened solid, a time knob on the axis. Two uses: "What a probe sees" (matched source, pulse or step, the probe anywhere;
   the arriving and returning waves under the trace in their tones) and "Match it" (a step through a source resistance, the
   probe at the load, ringing up the staircase to its final level, the finding, in the accent). */
import type { SimHandle, SimValues, SimView } from "kit";
import { gamma, type Line, loadName, OPEN, signed, WIDTH, waves } from "./model.ts";

type Scope = { t: number };
type Ctx = CanvasRenderingContext2D;

/** The probe's places along the line, 0 at the source and 1 at the load. */
export const PROBES = Array.from({ length: 11 }, (_, i) => i / 10);
export const PROBE_TEXTS = PROBES.map((x) => `x ${signed(x)}`);
/** The launched wave: a pulse of WIDTH or a step (model.ts reads OPEN as a step). */
export const WAVES = [WIDTH, OPEN];
export const WAVE_TEXTS = ["pulse", "step"];
/** The source resistances, in Z0. */
export const SOURCES = [0, 1 / 3, 1, 3];
const sourceName = (rs: number): string => (rs === 0 ? "0" : loadName(rs));
export const SOURCE_TEXTS = SOURCES.map((rs) => `${sourceName(rs)} · Γ ${signed(gamma(rs))}`);

/** One loop of each, in T: the pulse there and back with room to leave; the staircase long enough to settle. */
export const PROBE_LOOP = 3;
export const MATCH_LOOP = 10;

export const probeAt = (t: number): Scope => ({ t });
export const matchAt = probeAt;

/** What one figure shows: the line, where the probe is, how volts are counted, and the scope's span and range. */
interface Setup {
	line: Line;
	load: number;
	probe: number;
	/** Volts per V+: 1 for the probe's figure; Z0 / (Z0 + Rs) for "Match it", which counts in Vs. */
	scale: number;
	unit: string;
	lo: number;
	hi: number;
	duration: number;
	/** The level the staircase settles to, in Vs; and whether it rings forever (|ΓS ΓL| = 1). */
	final?: { level: number; rings: boolean };
	source?: string;
}

function probeSetup(p: SimValues): Setup {
	const load = p.load ?? 3;
	return {
		line: { gl: gamma(load), w: p.wave ?? WIDTH },
		load,
		probe: p.probe ?? 0.5,
		scale: 1,
		unit: "V+",
		lo: -1,
		hi: 2,
		duration: PROBE_LOOP,
	};
}

function matchSetup(p: SimValues): Setup {
	const load = p.load ?? 3;
	const rs = p.source ?? 1 / 3;
	const [gl, gs] = [gamma(load), gamma(rs)];
	const level = load >= OPEN ? 1 : load + rs === 0 ? 0 : load / (load + rs);
	return {
		line: { gl, gs, w: OPEN },
		load,
		probe: 1,
		scale: 1 / (1 + rs),
		unit: "Vs",
		lo: -0.5,
		hi: 2,
		duration: MATCH_LOOP,
		final: { level, rings: Math.abs(gs * gl) > 0.999 },
		source: `Rs ${sourceName(rs)}`,
	};
}

/** The voltage at x and t in the figure's unit: what went out towards the load, what came back, and their sum. */
interface Parts {
	out: number;
	back: number;
	sum: number;
}

function parts(s: Setup, x: number, t: number): Parts {
	const w = waves(x, t, s.line);
	return { out: s.scale * w.forward, back: s.scale * w.backward, sum: s.scale * w.total };
}

const volts = (s: Setup, x: number, t: number): number => parts(s, x, t).sum;

/** Where everything sits, in CSS px: the line from x0 to x1 on midline y, `a` px per unit there; the probe's rail; the scope
    from s0 (its hi) to s1 (its lo), `b` px per unit, its time axis at s1. Room is kept for the readout above and Play below. */
interface Frame {
	x0: number;
	x1: number;
	y: number;
	a: number;
	gap: number;
	rail: number;
	s0: number;
	s1: number;
	b: number;
	small: boolean;
}

const TOP = 36;
const BOTTOM = 70;
const BETWEEN = 44;
/** The line's scale against the scope's. */
const LINE_SCALE = 0.55;

function frame(v: SimView, s: Setup): Frame {
	const small = v.w < 600;
	const gap = small ? 4 : 5;
	const span = s.hi - s.lo;
	const b = (v.h - TOP - BOTTOM - BETWEEN - 16) / (span * (1 + LINE_SCALE));
	const a = b * LINE_SCALE;
	const y = TOP + s.hi * a;
	const rail = y + Math.max(-s.lo * a, gap) + 16;
	const s0 = rail + BETWEEN;
	const x0 = small ? 46 : 64;
	return { x0, x1: v.w - (small ? 76 : 88), y, a, gap, rail, s0, s1: s0 + span * b, b, small };
}

const scopeY = (f: Frame, s: Setup, volt: number): number => f.s0 + (s.hi - volt) * f.b;
const timeX = (f: Frame, s: Setup, t: number): number => f.x0 + ((f.x1 - f.x0) * t) / s.duration;

/** The concept tones: what goes out towards the load, what comes back; their sum, what the line and the probe show, is ink,
    and the accent is kept for the finding (the load's Γ, the level the staircase settles to). */
const OUT = "--info";
const BACK = "--ok";
const tintAlpha = (v: SimView): number => (v.theme.dark ? 0.2 : 0.15);

type Pt = [number, number];

/** Text with a 3 px halo in the page's tone, so it reads over any line it crosses. */
function label(
	v: SimView,
	text: string,
	x: number,
	y: number,
	style: { align?: CanvasTextAlign; color?: string; size?: number } = {},
) {
	const { ctx, theme } = v;
	ctx.save();
	ctx.font = `${style.size ?? 13}px ${theme.font}`;
	ctx.textAlign = style.align ?? "center";
	ctx.textBaseline = "middle";
	ctx.lineJoin = "round";
	ctx.lineWidth = 3;
	ctx.strokeStyle = theme.color("--bg");
	ctx.strokeText(text, x, y);
	ctx.fillStyle = theme.color(style.color ?? "--ink");
	ctx.fillText(text, x, y);
	ctx.restore();
}

function stroke(ctx: Ctx, pts: Pt[]) {
	ctx.beginPath();
	for (const [x, y] of pts) {
		ctx.lineTo(x, y);
	}
	ctx.stroke();
}

function hairline(v: SimView, pts: Pt[], token: string, width = 1, dash: number[] = []) {
	v.ctx.save();
	v.ctx.strokeStyle = v.theme.color(token);
	v.ctx.lineWidth = width;
	v.ctx.setLineDash(dash);
	stroke(v.ctx, pts);
	v.ctx.restore();
}

/** The area between a curve and the level `base`, a faint tint of one tone. */
function tint(v: SimView, pts: Pt[], base: number, token: string, alpha: number) {
	const { ctx, theme } = v;
	const first = pts[0];
	const last = pts.at(-1);
	if (!(first && last)) {
		return;
	}
	ctx.save();
	ctx.globalAlpha = alpha;
	ctx.fillStyle = theme.color(token);
	ctx.beginPath();
	ctx.moveTo(first[0], base);
	for (const [x, y] of pts) {
		ctx.lineTo(x, y);
	}
	ctx.lineTo(last[0], base);
	ctx.closePath();
	ctx.fill();
	ctx.restore();
}

/** A curve in one tone, drawn only where it leaves `base`, so a wave lying flat adds no line over the wires or the axis. */
function edge(v: SimView, pts: Pt[], base: number, token: string, width: number) {
	const { ctx, theme } = v;
	const off = pts.map(([, y]) => Math.abs(y - base) > 0.5);
	ctx.save();
	ctx.lineJoin = "round";
	ctx.strokeStyle = theme.color(token);
	ctx.lineWidth = width;
	ctx.beginPath();
	for (let i = 0; i < pts.length; i++) {
		const [x, y] = pts[i] ?? [0, 0];
		if (off[i] || off[i - 1] || off[i + 1]) {
			ctx.lineTo(x, y);
		} else {
			ctx.moveTo(x, y);
		}
	}
	ctx.stroke();
	ctx.restore();
}

/** The sum alone: the ink line, over the faintest neutral tint when `tinted` (the staircase), else bare (the line). */
function sumOnly(v: SimView, pts: Pt[], base: number, width: number, tinted = false) {
	if (tinted) {
		tint(v, pts, base, "--ink", v.theme.dark ? 0.05 : 0.04);
	}
	edge(v, pts, base, "--ink", width);
}

/** The parts on one base: what went out and what came back, each a faint tint under a thin edge in its tone; the sum in ink. */
function layered(v: SimView, curves: Record<keyof Parts, Pt[]>, base: number, width: number) {
	const parts = [
		[curves.out, OUT],
		[curves.back, BACK],
	] as const;
	for (const [pts, token] of parts) {
		tint(v, pts, base, token, tintAlpha(v));
	}
	for (const [pts, token] of parts) {
		edge(v, pts, base, token, 1);
	}
	edge(v, curves.sum, base, "--ink", width);
}

/** The parts at n + 1 samples of u from `from` to `to`, placed by `place`. */
function curves(
	from: number,
	to: number,
	n: number,
	at: (u: number) => Parts,
	place: (u: number, volt: number) => Pt,
): Record<keyof Parts, Pt[]> {
	const us = Array.from({ length: n + 1 }, (_, i) => from + ((to - from) * i) / n);
	const ps = us.map(at);
	const pick = (key: keyof Parts): Pt[] => us.map((u, i) => place(u, ps[i]?.[key] ?? 0));
	return { out: pick("out"), back: pick("back"), sum: pick("sum") };
}

function sample(
	from: number,
	to: number,
	n: number,
	at: (u: number) => [number, number],
): [number, number][] {
	return Array.from({ length: n + 1 }, (_, i) => at(from + ((to - from) * i) / n));
}

/** The wires, the source's block and the load across the wires' end: a resistor, a bar for a short, nothing when open. */
function wires(v: SimView, f: Frame, s: Setup) {
	const { ctx, theme } = v;
	for (const dy of [-f.gap, f.gap]) {
		hairline(
			v,
			[
				[f.x0, f.y + dy],
				[f.x1, f.y + dy],
			],
			"--muted",
			1.5,
		);
	}
	ctx.fillStyle = theme.color("--muted");
	ctx.fillRect(f.x0 - 12, f.y - f.gap - 7, 12, 2 * f.gap + 14);
	const name = s.source ? `source · ${s.source}` : "source";
	label(v, name, f.x0 - 12, f.y + f.gap + 20, { align: "left", color: "--muted", size: 12 });
	if (s.load >= OPEN) {
		return;
	}
	hairline(
		v,
		[
			[f.x1, f.y - f.gap],
			[f.x1, f.y + f.gap],
		],
		"--muted",
		1.5,
	);
	if (s.load > 0) {
		ctx.fillStyle = theme.color("--warn");
		ctx.fillRect(f.x1 - 3.5, f.y - f.gap - 4, 7, 2 * f.gap + 8);
	}
}

/** The load named beside its end, with its Γ, the finding, in the accent. */
function loadLabel(v: SimView, f: Frame, s: Setup) {
	const x = f.x1 + 12;
	label(v, loadName(s.load), x, f.y - 9, { align: "left" });
	const gl = s.line.gl;
	label(v, `Γ ${signed(gl)}`, x, f.y + 9, { align: "left", color: "--accent" });
}

/** The voltage along the line at time t, standing on the midline as on the opening: a thin ink line over faint tints of
    what is going out and what is coming back; under the staircase's still frame these are flat bands, so it shows the sum. */
function lineVoltage(v: SimView, f: Frame, s: Setup, t: number) {
	const n = Math.max(40, Math.round((f.x1 - f.x0) / 2));
	const place = (u: number, volt: number): Pt => [f.x0 + u * (f.x1 - f.x0), f.y - volt * f.a];
	const line = curves(0, 1, n, (u) => parts(s, u, t), place);
	if (s.final) {
		sumOnly(v, line.sum, f.y, 1.5);
	} else {
		layered(v, line, f.y, 1.5);
	}
}

/** The probe's rail under the line, a tick per place; the probe a hairline up through the line to a dot on the curve. */
function probe(v: SimView, f: Frame, s: Setup, t: number, rail: boolean) {
	const px = f.x0 + s.probe * (f.x1 - f.x0);
	if (rail) {
		hairline(
			v,
			[
				[f.x0, f.rail],
				[f.x1, f.rail],
			],
			"--rule-strong",
		);
		for (const x of PROBES) {
			const tx = f.x0 + x * (f.x1 - f.x0);
			hairline(
				v,
				[
					[tx, f.rail - 3],
					[tx, f.rail + 3],
				],
				"--rule-strong",
			);
		}
	}
	const volt = volts(s, s.probe, t);
	const py = f.y - volt * f.a;
	hairline(
		v,
		[
			[px, Math.min(py, f.y - f.gap) - 6],
			[px, rail ? f.rail : f.y + f.gap + 6],
		],
		"--ink",
	);
	dot(v, px, py, "--ink");
}

function dot(v: SimView, x: number, y: number, token: string) {
	const { ctx, theme } = v;
	ctx.beginPath();
	ctx.arc(x, y, 4.5, 0, 2 * Math.PI);
	ctx.fillStyle = theme.color(token);
	ctx.fill();
	ctx.lineWidth = 2;
	ctx.strokeStyle = theme.color("--bg");
	ctx.stroke();
}

/** The scope's frame: the time axis with a tick per T, the 0 V line, and a few volt levels named at the left. */
function axes(v: SimView, f: Frame, s: Setup) {
	hairline(
		v,
		[
			[f.x0, f.s1],
			[f.x1, f.s1],
		],
		"--ink",
	);
	hairline(
		v,
		[
			[f.x0, scopeY(f, s, 0)],
			[f.x1, scopeY(f, s, 0)],
		],
		"--rule-strong",
	);
	const every = f.small && s.duration > 5 ? 2 : 1;
	for (let t = 0; t <= s.duration; t++) {
		const x = timeX(f, s, t);
		hairline(
			v,
			[
				[x, f.s1],
				[x, f.s1 + 4],
			],
			"--ink",
		);
		if (t % every === 0) {
			label(v, t === 0 ? "0" : `${t} T`, x, f.s1 + 22, { color: "--muted", size: 12 });
		}
	}
	label(v, `voltage at ${s.final ? "the load" : "the probe"}`, f.x0, f.s0 - 22, {
		align: "left",
		color: "--muted",
		size: 12,
	});
	for (let volt = Math.ceil(s.lo); volt <= s.hi; volt++) {
		const text = volt === 1 ? `1 ${s.unit}` : signed(volt);
		label(v, text, f.x0 - 8, scopeY(f, s, volt), { align: "right", color: "--muted", size: 12 });
	}
}

/** The trace at the probe: the whole loop faint, the part up to t solid, its head a dot. The probe's figure shows the arriving
    and the returning wave under it in their tones; the staircase is the sum alone, over a faint neutral fill. */
function trace(v: SimView, f: Frame, s: Setup, t: number) {
	const at = (time: number): Pt => [timeX(f, s, time), scopeY(f, s, volts(s, s.probe, time))];
	const n = Math.max(60, Math.round(f.x1 - f.x0));
	v.ctx.save();
	v.ctx.lineJoin = "round";
	v.ctx.globalAlpha = 0.5;
	v.ctx.strokeStyle = v.theme.color("--muted");
	v.ctx.lineWidth = 1.25;
	stroke(v.ctx, sample(0, s.duration, n, at));
	v.ctx.restore();
	const head = at(t);
	hairline(v, [head, [head[0], f.s1]], "--rule");
	if (t > 0) {
		const m = Math.max(2, Math.round((n * t) / s.duration));
		const zero = scopeY(f, s, 0);
		const place = (time: number, volt: number): Pt => [timeX(f, s, time), scopeY(f, s, volt)];
		const past = curves(0, t, m, (time) => parts(s, s.probe, time), place);
		if (s.final) {
			sumOnly(v, past.sum, zero, 2, true);
		} else {
			layered(v, past, zero, 2);
			partNames(v, f, s, t);
		}
	}
	dot(v, head[0], head[1], "--ink");
}

/** The arriving and the returning wave named in their tones at the probe, once the trace has passed them: the colours' legend.
    The two names meet when the probe is near the load, where they arrive together; then the returning one is left out. */
function partNames(v: SimView, f: Frame, s: Setup, t: number) {
	const settle = (s.line.w ?? WIDTH) >= OPEN ? 0.3 : (s.line.w ?? WIDTH) / 2;
	const names = [
		{ text: "arriving", time: s.probe + settle, key: "out", token: OUT },
		{ text: "returning", time: 2 - s.probe + settle, key: "back", token: BACK },
	] as const;
	const [arriving] = names;
	for (const name of names) {
		const x = timeX(f, s, name.time);
		const apart = name === arriving || Math.abs(x - timeX(f, s, arriving.time)) > 72;
		const at = parts(s, s.probe, name.time);
		if (t < name.time || !apart || Math.abs(at[name.key]) < 0.02) {
			continue;
		}
		// A wave going down is named just under 0, inside its dip, clear of the time axis.
		const y = at[name.key] < 0 ? scopeY(f, s, 0) + 14 : scopeY(f, s, at.sum) - 14;
		label(v, name.text, x, y, { color: name.token, size: 12 });
	}
}

/** The level the staircase settles to, the finding: dashed across the scope and named past its end in the accent. */
function finalLevel(v: SimView, f: Frame, s: Setup) {
	if (!s.final) {
		return;
	}
	const y = scopeY(f, s, s.final.level);
	hairline(
		v,
		[
			[f.x0, y],
			[f.x1, y],
		],
		"--accent",
		1,
		[4, 4],
	);
	label(v, s.final.rings ? "rings round" : "settles at", f.x1 + 10, y - 9, {
		align: "left",
		color: "--muted",
		size: 12,
	});
	label(v, `${signed(s.final.level)} ${s.unit}`, f.x1 + 10, y + 9, {
		align: "left",
		color: "--accent",
	});
}

function draw(v: SimView, c: Scope, s: Setup, rail: boolean) {
	const f = frame(v, s);
	const t = Math.min(Math.max(c.t, 0), s.duration);
	lineVoltage(v, f, s, t);
	wires(v, f, s);
	probe(v, f, s, t, rail);
	loadLabel(v, f, s);
	axes(v, f, s);
	finalLevel(v, f, s);
	trace(v, f, s, t);
}

export const probeDraw = (v: SimView, c: Scope, p: SimValues): void =>
	draw(v, c, probeSetup(p), true);
export const matchDraw = (v: SimView, c: Scope, p: SimValues): void =>
	draw(v, c, matchSetup(p), false);

const timeKnob = (v: SimView, s: Setup): SimHandle => {
	const f = frame(v, s);
	return { time: true, rail: [f.x0, f.s1, f.x1, f.s1] };
};

/** The probe on its rail under the line, and the time on the scope's axis. */
export function probeKnobs(_c: Scope, p: SimValues, v: SimView): SimHandle[] {
	const s = probeSetup(p);
	const f = frame(v, s);
	return [{ param: "probe", rail: [f.x0, f.rail, f.x1, f.rail] }, timeKnob(v, s)];
}

export const matchKnobs = (_c: Scope, p: SimValues, v: SimView): SimHandle[] => [
	timeKnob(v, matchSetup(p)),
];

function readout(s: Setup, t: number): string {
	const volt = volts(s, s.probe, t);
	return `V = ${signed(Math.abs(volt) < 0.005 ? 0 : volt)} ${s.unit} at t = ${Math.max(0, t).toFixed(1)} T`;
}

export const probeReadout = (c: Scope, p: SimValues): string => readout(probeSetup(p), c.t);
export const matchReadout = (c: Scope, p: SimValues): string => readout(matchSetup(p), c.t);
