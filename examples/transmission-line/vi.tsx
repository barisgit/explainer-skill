"use client";
/* Why anything returns: the load's end of the line on the plane of voltage and current (current times Z0, so a wave's V and I·Z0
   are equal). The arriving wave is the point (1, 1); a returning wave can only add along the line of slope −1, since it carries
   I·Z0 = −V; the load allows only V = ZL·I, a line through 0. Where the two lines cross is the sum at the load, and how far the
   returning wave had to go to reach it is Γ. The load's line has a knob at its end: drag it round. */
import type { SimHandle, SimValues, SimView } from "kit";
import { gamma, LOADS, loadName, OPEN, signed } from "./model.ts";

/** The plane's reach, in V+: both axes from 0 to TOP, with room below and left for the arrows' names. */
const TOP = 2.35;
/** The load's line and its knob reach this far from 0. */
const REACH = 2.2;
/** The sums' width, and the room between them and the plane. */
const TABLE = 200;
const GAP = 56;

interface Plane {
	/** The plane's 0, and pixels per V+. */
	x0: number;
	y0: number;
	k: number;
	/** Whether the equation goes beside the plane (desktop) or under it (phone). */
	beside: boolean;
}

/** The plane in a w by h canvas: square, on the left of a wide one with the sums beside it, on top of a tall one. */
function plane(v: { w: number; h: number }): Plane {
	const beside = v.w / v.h > 1.2;
	const side = beside ? Math.min(v.h - 60, v.w * 0.5) : Math.min(v.w - 56, v.h * 0.6);
	const k = side / TOP;
	// Wide: the plane and the sums beside it (TABLE wide, GAP after the plane) centred together.
	const left = beside ? Math.max(40, (v.w - side - GAP - TABLE) / 2) : (v.w - side) / 2 + 14;
	return { x0: left, y0: 16 + side, k, beside };
}

const at = (pl: Plane, i: number, u: number): [number, number] => [
	pl.x0 + pl.k * i,
	pl.y0 - pl.k * u,
];

/** The load's line's direction, a unit vector in (I·Z0, V): (1, r) for a load of r Z0, straight up for open. */
const direction = (r: number): [number, number] =>
	r >= OPEN ? [0, 1] : [1 / Math.hypot(1, r), r / Math.hypot(1, r)];

const SIGN = (g: number) => (g > 0 ? "--accent" : g < 0 ? "--info" : "--muted");

function text(
	v: SimView,
	words: string,
	x: number,
	y: number,
	style: { color?: string; align?: CanvasTextAlign; size?: number } = {},
) {
	const { ctx, theme } = v;
	ctx.save();
	ctx.font = `${style.size ?? 13}px ${theme.font}`;
	ctx.textAlign = style.align ?? "left";
	ctx.textBaseline = "middle";
	ctx.lineJoin = "round";
	ctx.lineWidth = 3;
	ctx.strokeStyle = theme.color("--bg");
	ctx.strokeText(words, x, y);
	ctx.fillStyle = theme.color(style.color ?? "--ink");
	ctx.fillText(words, x, y);
	ctx.restore();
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
	const head = Math.min(11, length * 0.4);
	const base: [number, number] = [b[0] - ux * head, b[1] - uy * head];
	segment(v, a, base, color, 2.25);
	const { ctx, theme } = v;
	ctx.beginPath();
	ctx.moveTo(...b);
	ctx.lineTo(base[0] - uy * head * 0.45, base[1] + ux * head * 0.45);
	ctx.lineTo(base[0] + uy * head * 0.45, base[1] - ux * head * 0.45);
	ctx.closePath();
	ctx.fillStyle = theme.color(color);
	ctx.fill();
}

function axes(v: SimView, pl: Plane) {
	segment(v, at(pl, 0, 0), at(pl, TOP, 0), "--rule-strong");
	segment(v, at(pl, 0, 0), at(pl, 0, TOP), "--rule-strong");
	for (const n of [1, 2]) {
		segment(v, at(pl, n, 0), at(pl, n, -0.05), "--rule-strong");
		segment(v, at(pl, 0, n), at(pl, -0.05, n), "--rule-strong");
		text(v, String(n), ...at(pl, n, -0.14), { color: "--muted", align: "center", size: 12 });
		text(v, String(n), ...at(pl, -0.12, n), { color: "--muted", align: "right", size: 12 });
	}
	text(v, "current × Z₀", ...at(pl, TOP, -0.3), { color: "--muted", align: "right", size: 12 });
	const [x, y] = at(pl, 0.04, TOP);
	text(v, "voltage", x + 4, y, { color: "--muted", size: 12 });
}

/** The line every returning wave keeps to, through the arriving wave's point: I·Z0 = −V, slope −1. */
function returning(v: SimView, pl: Plane) {
	segment(v, at(pl, 0, 2), at(pl, 2, 0), "--muted", 1, [3, 4]);
	const [x, y] = at(pl, 0.3, 1.7);
	text(v, "a returning wave adds along here", x + 10, y - 4, { color: "--muted", size: 12 });
}

export function viDraw(v: SimView, _state: unknown, p: SimValues) {
	const r = p.load ?? 0;
	const g = gamma(r);
	const pl = plane(v);
	axes(v, pl);
	returning(v, pl);
	const [dx, dy] = direction(r);
	segment(v, at(pl, 0, 0), at(pl, dx * REACH, dy * REACH), "--ink", 1.5);
	const [lx, ly] = at(pl, dx * REACH, dy * REACH);
	// Above the knob, or under it when the line is shallow, where the returning wave's name may stand above.
	text(v, `load ${loadName(r)}`, lx, ly + (dx > 0.5 && dy > 0.05 ? 26 : -24), { align: "center" });
	const sum = at(pl, 1 - g, 1 + g);
	arrow(v, at(pl, 0, 0), at(pl, 1, 1), "--muted");
	text(v, "arriving", ...at(pl, 0.52, 0.44), { color: "--muted", size: 12, align: "left" });
	arrow(v, at(pl, 1, 1), sum, SIGN(g));
	if (g !== 0) {
		// Beside the arrow's middle, on the side away from 0.
		const [mx, my] = at(pl, 1 - g / 2, 1 + g / 2);
		text(v, `returning, Γ ${signed(g)}`, mx + 12, my - 12, { color: SIGN(g), size: 13 });
	}
	const { ctx, theme } = v;
	ctx.beginPath();
	ctx.arc(...sum, 4.5, 0, 2 * Math.PI);
	ctx.fillStyle = theme.color("--ink");
	ctx.fill();
	sums(v, pl, r, g);
}

/** The sum at the load, written out: the arriving wave plus the returning one, and their ratio, the load. */
function sums(v: SimView, pl: Plane, r: number, g: number) {
	const side = TOP * pl.k;
	const x = pl.beside ? pl.x0 + side + GAP : pl.x0 - 14;
	const y = pl.beside ? pl.y0 - side * 0.72 : pl.y0 + 44;
	const rows: [string, string, string, string][] = [
		["", "V", "I·Z₀", ""],
		["arriving", "1", "1", "--muted"],
		["returning", signed(g), signed(-g), SIGN(g)],
		["at the load", signed(1 + g), signed(1 - g), "--ink"],
	];
	rows.forEach(([name, volts, amps, color], i) => {
		const row = y + i * 24;
		const tone = i === 0 ? "--muted" : color;
		text(v, name, x, row, { color: tone, size: i === 0 ? 12 : 13 });
		text(v, volts, x + 128, row, { color: tone, align: "right", size: i === 0 ? 12 : 13 });
		text(v, amps, x + 184, row, { color: tone, align: "right", size: i === 0 ? 12 : 13 });
	});
	segment(v, [x, y + 60], [x + 184, y + 60], "--rule-strong");
	const ratio = r >= OPEN ? "V / I·Z₀ = ∞: open" : `V / I·Z₀ = ${signed(r)}: ${loadName(r)}`;
	text(v, ratio, x, y + 100, { size: 13 });
}

/** The knob at the end of the load's line. */
export function viKnobs(_state: unknown, p: SimValues, v: SimView): SimHandle[] {
	const pl = plane(v);
	const [dx, dy] = direction(p.load ?? 0);
	const [x, y] = at(pl, dx * REACH, dy * REACH);
	return [{ id: "load", x, y, label: "Load line" }];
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
