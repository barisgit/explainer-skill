"use client";
/* Why anything returns: the load's end of the line on the plane of voltage and current (current times Z0, so a wave's V and I·Z0
   are equal). The arriving wave is the point (1, 1); a returning wave can only add along the line of slope −1, since it carries
   I·Z0 = −V; the load allows only V = ZL·I, a line through 0. Where the two lines cross is the sum at the load, read off both
   axes and written out as sums in the plane's empty corner; how far the returning wave had to go to reach it is Γ. Tones are the
   page's concepts: the arriving wave --info, the returning one --ok, what the load shows ink, Γ the accent. The load's line has
   a knob at its end, the load param's: drag it round. */
import type { SimHandle, SimValues, SimView } from "kit";
import { gamma, LOADS, loadName, OPEN, signed } from "./model.ts";

/** The plane's height, in V+ (the voltage axis from 0 to TOP); the current axis reaches at least as far. */
const TOP = 2.35;
/** How far right the current axis may reach, so a wide canvas centres the plane rather than stretching an empty axis. */
const RIGHT_CAP = 3;
/** The load's line and its knob reach this far from 0, so every load leaves the plane's top right corner free for the sums. */
const REACH = 2.2;
/** Where the sums start when they fit in the plane's top right corner: right of every load's line. */
const CORNER = 1.75;
/** Room around the plane: the voltage ticks on the left, the current ticks and the axis's name below. */
const PAD = { left: 40, right: 14, top: 14, bottom: 46 };
/** The two lines of sums: their height, the label column's width, and about the whole block's width. */
const LINE = 24;
const SUMS_WIDTH = 180;
const KEY = 48;
/** The sums are the figure's reading, set a step above its labels. */
const SUM_SIZE = 15;

const ARRIVING = "--info";
const RETURNING = "--ok";
const FINDING = "--accent";

interface Plane {
	/** The plane's 0, pixels per V+, and how far the current axis reaches. */
	x0: number;
	y0: number;
	k: number;
	right: number;
	/** The sums' top left corner: ending at the plane's top right corner, or under the plane on a narrow canvas. */
	sums: [number, number];
}

/** The plane in a w by h canvas: as tall as it can be, the sums in its top right corner, or under it when that is too narrow. */
function plane(v: { w: number; h: number }): Plane {
	const across = v.w - PAD.left - PAD.right;
	const inside = Math.min((v.h - PAD.top - PAD.bottom) / TOP, across / TOP);
	// The sums need their width right of CORNER, inside the current axis's reach.
	const corner = (Math.min(across / inside, RIGHT_CAP) - CORNER) * inside >= SUMS_WIDTH;
	const k = corner
		? inside
		: Math.min((v.h - PAD.top - PAD.bottom - 2 * LINE - 8) / TOP, across / TOP);
	const right = Math.min(across / k, RIGHT_CAP);
	const x0 = PAD.left + (across - right * k) / 2;
	const y0 = PAD.top + TOP * k;
	const sums: [number, number] = corner
		? [x0 + Math.max(CORNER * k, right * k - SUMS_WIDTH), PAD.top + 14]
		: [x0 - PAD.left + 8, y0 + PAD.bottom + 4];
	return { x0, y0, k, right, sums };
}

const at = (pl: Plane, i: number, u: number): [number, number] => [
	pl.x0 + pl.k * i,
	pl.y0 - pl.k * u,
];

/** The load's line's direction, a unit vector in (I·Z0, V): (1, r) for a load of r Z0, straight up for open. */
const direction = (r: number): [number, number] =>
	r >= OPEN ? [0, 1] : [1 / Math.hypot(1, r), r / Math.hypot(1, r)];

interface Style {
	color?: string;
	align?: CanvasTextAlign;
	size?: number;
	weight?: number;
}

/** Text on a halo of the background, so it stays legible over a line. Returns its width. */
function text(v: SimView, words: string, x: number, y: number, style: Style = {}): number {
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
	const width = ctx.measureText(words).width;
	ctx.restore();
	return width;
}

/** Words in several tones on one line, from x: each run as [words, tone]. */
function runs(v: SimView, parts: [string, string][], x: number, y: number, size = 13) {
	let left = x;
	for (const [words, color] of parts) {
		left += text(v, words, left, y, { color, size, weight: color === "--ink" ? 600 : 400 });
	}
}

function segment(
	v: SimView,
	a: [number, number],
	b: [number, number],
	color: string,
	width = 1,
	dash: number[] = [],
) {
	const { ctx, theme } = v;
	ctx.save();
	ctx.strokeStyle = theme.color(color);
	ctx.lineWidth = width;
	ctx.setLineDash(dash);
	ctx.beginPath();
	ctx.moveTo(...a);
	ctx.lineTo(...b);
	ctx.stroke();
	ctx.restore();
}

/** An arrow from a to b with a filled head, which a short arrow keeps in proportion. */
function arrow(v: SimView, a: [number, number], b: [number, number], color: string) {
	const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
	if (length < 2) {
		return;
	}
	const [ux, uy] = [(b[0] - a[0]) / length, (b[1] - a[1]) / length];
	const head = Math.min(13, length * 0.4);
	const base: [number, number] = [b[0] - ux * head, b[1] - uy * head];
	segment(v, a, base, color, 2.5);
	const { ctx, theme } = v;
	ctx.beginPath();
	ctx.moveTo(...b);
	ctx.lineTo(base[0] - uy * head * 0.42, base[1] + ux * head * 0.42);
	ctx.lineTo(base[0] + uy * head * 0.42, base[1] - ux * head * 0.42);
	ctx.closePath();
	ctx.fillStyle = theme.color(color);
	ctx.fill();
}

/** The axes, their ticks at 1 and 2 (left out where the sum's own reading stands), and their names. */
function axes(v: SimView, pl: Plane, sum: [number, number]) {
	segment(v, at(pl, 0, 0), at(pl, pl.right, 0), "--rule-strong");
	segment(v, at(pl, 0, 0), at(pl, 0, TOP), "--rule-strong");
	const tick = { color: "--muted", size: 12 };
	for (const n of [1, 2]) {
		segment(v, at(pl, n, 0), at(pl, n, -0.05), "--rule-strong");
		segment(v, at(pl, 0, n), at(pl, -0.05, n), "--rule-strong");
		if (Math.abs(sum[0] - n) > 0.2) {
			text(v, String(n), at(pl, n, 0)[0], pl.y0 + 16, { ...tick, align: "center" });
		}
		if (Math.abs(sum[1] - n) > 0.12) {
			text(v, String(n), pl.x0 - 10, at(pl, 0, n)[1], { ...tick, align: "right" });
		}
	}
	text(v, "current × Z₀", at(pl, pl.right, 0)[0], pl.y0 + 36, { ...tick, align: "right" });
	text(v, "voltage", pl.x0 + 8, at(pl, 0, TOP)[1] + 2, tick);
}

/** The sum at the load read off both axes: dashed guides to them and its two values on them, in ink. */
function readings(v: SimView, pl: Plane, i: number, u: number) {
	const dot = at(pl, i, u);
	segment(v, dot, at(pl, i, 0), "--rule-strong", 1, [2, 3]);
	segment(v, dot, at(pl, 0, u), "--rule-strong", 1, [2, 3]);
	const ink = { weight: 600 };
	text(v, signed(i), dot[0], pl.y0 + 16, { ...ink, align: "center" });
	text(v, signed(u), pl.x0 - 10, dot[1], { ...ink, align: "right" });
	const { ctx, theme } = v;
	ctx.beginPath();
	ctx.arc(...dot, 5, 0, 2 * Math.PI);
	ctx.fillStyle = theme.color("--ink");
	ctx.fill();
}

/** The line every returning wave keeps to, through the arriving wave's point (I·Z0 = −V, slope −1), named along the half of it
    the returning arrow leaves free, on the side away from 0. */
function returnLine(v: SimView, pl: Plane, g: number) {
	segment(v, at(pl, 0, 2), at(pl, 2, 0), "--muted", 1, [3, 4]);
	// The lower half's name sits further out, clear of the returning arrow's name at its start.
	const [x, y] = g > 0 ? at(pl, 1.6, 0.4) : at(pl, 0.5, 1.5);
	const { ctx } = v;
	ctx.save();
	ctx.translate(x + 7, y - 7);
	ctx.rotate(Math.PI / 4);
	text(v, "returning waves add along here", 0, 0, {
		color: "--muted",
		size: 12,
		align: "center",
	});
	ctx.restore();
}

/** The load's line from 0, its name beside the knob at its end: right of a steep line's, under a shallow line's and over a flat
    one's (a short's lies on the current axis), ending at it. */
function loadLine(v: SimView, pl: Plane, r: number) {
	const [dx, dy] = direction(r);
	const [kx, ky] = at(pl, dx * REACH, dy * REACH);
	segment(v, at(pl, 0, 0), [kx, ky], "--ink", 1.5);
	const steep = dy > 0.85;
	const under = dy > 0.2 ? 26 : -38;
	text(v, `load ${loadName(r)}`, steep ? kx + 18 : kx + 12, steep ? ky + 4 : ky + under, {
		align: steep ? "left" : "right",
		weight: 600,
	});
}

/** The two waves as arrows: the arriving one from 0 to (1, 1), the returning one from there to the sum, each named by its tone. */
function waves(v: SimView, pl: Plane, g: number) {
	arrow(v, at(pl, 0, 0), at(pl, 1, 1), ARRIVING);
	text(v, "arriving", ...at(pl, 0.56, 0.4), { color: ARRIVING });
	arrow(v, at(pl, 1, 1), at(pl, 1 - g, 1 + g), RETURNING);
	// Right of the arriving tip, where the returning arrow starts: every load's line and the returning arrow leave it free.
	const [tx, ty] = at(pl, 1, 1);
	const width = text(v, g === 0 ? "nothing returns, " : "returning, ", tx + 16, ty - 3, {
		color: RETURNING,
	});
	text(v, `Γ ${signed(g)}`, tx + 16 + width, ty - 3, { color: FINDING, weight: 600 });
}

/** The sums at the load, written out: each axis's arriving value plus the returning one gives what the load shows. */
function sums(v: SimView, pl: Plane, g: number) {
	const [x, y] = pl.sums;
	const plus = (n: number) => `${n < 0 ? " − " : " + "}${signed(Math.abs(n))}`;
	const lines: [string, number][] = [
		["V", g],
		["I·Z₀", -g],
	];
	lines.forEach(([name, back], row) => {
		const line = y + row * LINE;
		text(v, name, x, line, { color: "--muted", size: 13 });
		runs(
			v,
			[
				["1", ARRIVING],
				[plus(back), RETURNING],
				[` = ${signed(1 + back)}`, "--ink"],
			],
			x + KEY,
			line,
			SUM_SIZE,
		);
	});
}

export function viDraw(v: SimView, _state: unknown, p: SimValues) {
	const r = p.load ?? 0;
	const g = gamma(r);
	const pl = plane(v);
	axes(v, pl, [1 - g, 1 + g]);
	returnLine(v, pl, g);
	loadLine(v, pl, r);
	readings(v, pl, 1 - g, 1 + g);
	waves(v, pl, g);
	sums(v, pl, g);
}

/** The knob at the end of the load's line: the load param's, dragged round through viDrag. */
export function viKnobs(_state: unknown, p: SimValues, v: SimView): SimHandle[] {
	const pl = plane(v);
	const [dx, dy] = direction(p.load ?? 0);
	const [x, y] = at(pl, dx * REACH, dy * REACH);
	return [{ param: "load", x, y }];
}

/** A drag turns the load's line toward the pointer: the load whose line points nearest it. */
export function viDrag(
	_state: unknown,
	_id: string,
	to: { x: number; y: number; w: number; h: number },
	_p: SimValues,
) {
	const pl = plane(to);
	const angle = Math.atan2(Math.max(pl.y0 - to.y, 0), Math.max(to.x - pl.x0, 0));
	const angleOf = (r: number) => Math.atan2(direction(r)[1], direction(r)[0]);
	const load = LOADS.reduce((best, r) =>
		Math.abs(angleOf(r) - angle) < Math.abs(angleOf(best) - angle) ? r : best,
	);
	return { load };
}
