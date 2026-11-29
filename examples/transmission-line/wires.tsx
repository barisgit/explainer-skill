"use client";
/* A two-wire line seen end on. Each wire carries a charge λ per unit length, so in this cross-section it is a line charge, whose
   field falls as 1/r (Gauss's law on a cylinder), not as a point charge's 1/r²: E = Σ (λᵢ / 2πε₀) (r − rᵢ) / |r − rᵢ|², here in
   canvas pixels with λ = ±1 and the constant dropped. The shading is log |E|; field lines start on a + wire and end on a − wire
   (or leave the picture), twelve per wire, so their density follows |E|; dashes run along them in the direction of E. For one +
   and one − wire of diameter d at centre distance D, Z₀ = (η₀/π) acosh(D/d), with η₀ = 376.7 Ω in air. */
import type { SimPointer, SimView } from "kit";

type SimHandleSpot = { x: number; y: number; label: string };

type Wire = { x: number; y: number; q: number };
type Wires = {
	wires: Wire[];
	t: number;
	drag: number;
	/** Where the press went down, in CSS pixels: a move within SLOP of it is still a click. */
	from: { x: number; y: number };
	moved: boolean;
	out: boolean;
	lines: Float32Array[];
	linesKey: string;
	heat?: HTMLCanvasElement;
	heatKey: string;
	/** The canvas's size at the last draw, for the readout's distances. */
	w: number;
	h: number;
};

/** A wire's drawn radius in CSS pixels: its diameter d is twice this. */
const RADIUS = 11;
const HIT = 22;
/** How far a press may wander, in CSS pixels, and still be a click that flips the charge. */
const SLOP = 4;
const LINES_PER_WIRE = 12;
const MAX_WIRES = 6;
const CELL = 4;
const ETA0 = 376.73;

export function wiresInit(): Wires {
	return {
		wires: [
			{ x: 0.38, y: 0.5, q: 1 },
			{ x: 0.62, y: 0.5, q: -1 },
		],
		t: 0,
		drag: -1,
		from: { x: 0, y: 0 },
		moved: false,
		out: false,
		lines: [],
		linesKey: "",
		heatKey: "",
		w: 0,
		h: 0,
	};
}

export function wiresStep(s: Wires, dt: number) {
	s.t += dt;
}

/** The field at (x, y), in pixels, of wires placed on a w by h canvas. */
function field(wires: Wire[], w: number, h: number, x: number, y: number): [number, number] {
	let ex = 0;
	let ey = 0;
	for (const c of wires) {
		const dx = x - c.x * w;
		const dy = y - c.y * h;
		const r2 = dx * dx + dy * dy || 1e-9;
		ex += (c.q * dx) / r2;
		ey += (c.q * dy) / r2;
	}
	return [ex, ey];
}

/** The wire whose surface (x, y) is inside, or -1. */
const inside = (wires: Wire[], w: number, h: number, x: number, y: number) =>
	wires.findIndex((c) => Math.hypot(x - c.x * w, y - c.y * h) < RADIUS);

/**
 * One field line from (x, y), followed along E (dir 1) or against it (dir -1) by midpoint steps of 3 px until it reaches a wire's
 * surface or leaves the canvas; with the wire it ended in (-1 for none).
 */
function trace(wires: Wire[], w: number, h: number, x: number, y: number, dir: number) {
	const pts = [x, y];
	let px = x;
	let py = y;
	const along = (ax: number, ay: number): [number, number] => {
		const [ex, ey] = field(wires, w, h, ax, ay);
		const m = Math.hypot(ex, ey) || 1;
		return [(dir * ex) / m, (dir * ey) / m];
	};
	for (let i = 0; i < 900; i++) {
		const [ux, uy] = along(px, py);
		const [mx, my] = along(px + ux * 1.5, py + uy * 1.5);
		px += mx * 3;
		py += my * 3;
		pts.push(px, py);
		const hit = inside(wires, w, h, px, py);
		if (hit >= 0 || px < -20 || py < -20 || px > w + 20 || py > h + 20) {
			return { pts, end: hit };
		}
	}
	return { pts, end: -1 };
}

/** The point list run backwards, so a line traced against E still points along it. */
function reversed(pts: number[]): Float32Array {
	const out = new Float32Array(pts.length);
	for (let i = 0; i < pts.length; i += 2) {
		out[pts.length - 2 - i] = pts[i] ?? 0;
		out[pts.length - 1 - i] = pts[i + 1] ?? 0;
	}
	return out;
}

/**
 * The field lines: from each + wire along E; from each − wire against E, kept only when they do not end on a + wire, whose own
 * lines already draw them. Each line points along E.
 */
function fieldLines(wires: Wire[], w: number, h: number): Float32Array[] {
	const lines: Float32Array[] = [];
	for (const c of wires) {
		for (let k = 0; k < LINES_PER_WIRE; k++) {
			const a = ((k + 0.5) / LINES_PER_WIRE) * Math.PI * 2;
			const x = c.x * w + Math.cos(a) * (RADIUS + 1);
			const y = c.y * h + Math.sin(a) * (RADIUS + 1);
			const { pts, end } = trace(wires, w, h, x, y, c.q);
			if (c.q > 0) {
				lines.push(Float32Array.from(pts));
			} else if (!(end >= 0 && (wires[end]?.q ?? 0) > 0)) {
				lines.push(reversed(pts));
			}
		}
	}
	return lines;
}

/** The shading's pixels, a cell each: the page's tone where the field is weak, the accent where it is strong (log |E|). */
function shade(v: SimView, s: Wires, cw: number, ch: number, img: ImageData) {
	const bg = v.theme.rgb("--bg");
	const accent = v.theme.rgb("--accent");
	// The field of one wire at a tenth of the canvas's short side: the shading's middle.
	const e0 = 1 / (0.1 * Math.min(v.w, v.h));
	for (let j = 0; j < ch; j++) {
		for (let i = 0; i < cw; i++) {
			const [ex, ey] = field(s.wires, v.w, v.h, (i + 0.5) * CELL, (j + 0.5) * CELL);
			const level = Math.min(1, Math.max(0, (Math.log10(Math.hypot(ex, ey) / e0) + 1) / 1.8));
			const a = 0.03 + 0.42 * level * level;
			const o = (j * cw + i) * 4;
			for (const c of [0, 1, 2]) {
				img.data[o + c] = (bg[c] ?? 0) + ((accent[c] ?? 0) - (bg[c] ?? 0)) * a;
			}
			img.data[o + 3] = 255;
		}
	}
}

/** The shading of log |E| as a small canvas to scale up; made again on any change. */
function heatmap(v: SimView, s: Wires): HTMLCanvasElement {
	const key = `${v.w}x${v.h}:${v.theme.color("--accent")}:${v.theme.color("--bg")}:${JSON.stringify(s.wires)}`;
	if (s.heat && s.heatKey === key) {
		return s.heat;
	}
	const cw = Math.ceil(v.w / CELL);
	const ch = Math.ceil(v.h / CELL);
	const canvas = s.heat ?? document.createElement("canvas");
	canvas.width = cw;
	canvas.height = ch;
	const ctx = canvas.getContext("2d");
	if (ctx) {
		const img = ctx.createImageData(cw, ch);
		shade(v, s, cw, ch, img);
		ctx.putImageData(img, 0, 0);
	}
	s.heat = canvas;
	s.heatKey = key;
	return canvas;
}

/** An arrowhead at the point a line has run `at` px from its start, pointing along it. */
function arrowhead(ctx: CanvasRenderingContext2D, line: Float32Array, at: number) {
	let run = 0;
	for (let i = 2; i < line.length - 2; i += 2) {
		const x = line[i] ?? 0;
		const y = line[i + 1] ?? 0;
		const dx = x - (line[i - 2] ?? 0);
		const dy = y - (line[i - 1] ?? 0);
		run += Math.hypot(dx, dy);
		if (run >= at) {
			const m = Math.hypot(dx, dy) || 1;
			const [ux, uy] = [dx / m, dy / m];
			ctx.moveTo(x - ux * 7 - uy * 4, y - uy * 7 + ux * 4);
			ctx.lineTo(x, y);
			ctx.lineTo(x - ux * 7 + uy * 4, y - uy * 7 - ux * 4);
			return;
		}
	}
}

const lengthOf = (line: Float32Array) => {
	let run = 0;
	for (let i = 2; i < line.length; i += 2) {
		run += Math.hypot((line[i] ?? 0) - (line[i - 2] ?? 0), (line[i + 1] ?? 0) - (line[i - 1] ?? 0));
	}
	return run;
};

function path(ctx: CanvasRenderingContext2D, line: Float32Array) {
	ctx.moveTo(line[0] ?? 0, line[1] ?? 0);
	for (let i = 2; i < line.length; i += 2) {
		ctx.lineTo(line[i] ?? 0, line[i + 1] ?? 0);
	}
}

/** The field lines with an arrowhead each, and, while it runs, dashes moving along them in the direction of E. */
function drawLines(v: SimView, s: Wires) {
	const { ctx, w, h, theme } = v;
	const key = `${w}x${h}:${JSON.stringify(s.wires)}`;
	if (s.linesKey !== key) {
		s.lines = fieldLines(s.wires, w, h);
		s.linesKey = key;
	}
	ctx.strokeStyle = theme.color("--ink");
	ctx.lineWidth = 1.25;
	ctx.globalAlpha = 0.45;
	ctx.beginPath();
	for (const line of s.lines) {
		path(ctx, line);
		arrowhead(ctx, line, Math.min(lengthOf(line) / 2, 110));
	}
	ctx.stroke();
	ctx.globalAlpha = 1;
	if (v.still) {
		return;
	}
	ctx.lineWidth = 2.5;
	ctx.lineCap = "round";
	ctx.setLineDash([3, 27]);
	ctx.lineDashOffset = -((s.t * 40) % 30);
	ctx.beginPath();
	for (const line of s.lines) {
		path(ctx, line);
	}
	ctx.stroke();
	ctx.setLineDash([]);
	ctx.lineCap = "butt";
}

function drawWires(v: SimView, s: Wires) {
	const { ctx, w, h, theme } = v;
	for (const [i, c] of s.wires.entries()) {
		const x = c.x * w;
		const y = c.y * h;
		ctx.globalAlpha = i === s.drag && s.out ? 0.3 : 1;
		ctx.beginPath();
		ctx.arc(x, y, RADIUS, 0, Math.PI * 2);
		ctx.fillStyle = theme.color(c.q > 0 ? "--accent" : "--info");
		ctx.fill();
		ctx.strokeStyle = theme.color("--bg");
		ctx.lineWidth = 2.5;
		ctx.beginPath();
		ctx.moveTo(x - 5, y);
		ctx.lineTo(x + 5, y);
		if (c.q > 0) {
			ctx.moveTo(x, y - 5);
			ctx.lineTo(x, y + 5);
		}
		ctx.stroke();
	}
	ctx.globalAlpha = 1;
}

export function wiresDraw(v: SimView, s: Wires) {
	s.w = v.w;
	s.h = v.h;
	v.ctx.imageSmoothingEnabled = true;
	v.ctx.drawImage(heatmap(v, s), 0, 0, v.w, v.h);
	drawLines(v, s);
	drawWires(v, s);
}

/** The pair's spacing and impedance, when the wires are one + and one −. */
export function wiresReadout(s: Wires): string {
	const [a, b] = s.wires;
	if (!(a && b) || s.wires.length !== 2 || a.q === b.q) {
		return "Z₀ needs one + and one − wire";
	}
	if (!s.w) {
		return "Z₀ = 120 Ω · acosh(D/d)";
	}
	const ratio = Math.hypot((a.x - b.x) * s.w, (a.y - b.y) * s.h) / (2 * RADIUS);
	return ratio <= 1
		? "The wires touch"
		: `D/d = ${ratio.toFixed(1)} · Z₀ = ${Math.round((ETA0 / Math.PI) * Math.acosh(ratio))} Ω`;
}

/** The index of the wire whose centre is nearest (x, y) within HIT, else -1. */
function nearest(s: Wires, e: SimPointer): number {
	let best = -1;
	let bestDistance = HIT;
	s.wires.forEach((c, i) => {
		const distance = Math.hypot(e.x - c.x * e.w, e.y - c.y * e.h);
		if (distance < bestDistance) {
			best = i;
			bestDistance = distance;
		}
	});
	return best;
}

/** Drag a wire; click it to flip its charge; click empty space to add one; drag one off the edge to remove it. */
export function wiresPointer(s: Wires, e: SimPointer): boolean {
	if (e.kind === "down") {
		s.drag = nearest(s, e);
		s.from = { x: e.x, y: e.y };
		s.moved = false;
		if (s.drag < 0 && s.wires.length < MAX_WIRES) {
			s.wires.push({ x: e.x / e.w, y: e.y / e.h, q: 1 });
			s.drag = s.wires.length - 1;
			s.moved = true;
		}
		return true;
	}
	const c = s.wires[s.drag];
	if (!c) {
		return false;
	}
	if (e.kind === "move") {
		if (!s.moved && Math.hypot(e.x - s.from.x, e.y - s.from.y) < SLOP) {
			return false;
		}
		s.moved = true;
		c.x = e.x / e.w;
		c.y = e.y / e.h;
		s.out = e.x < 0 || e.y < 0 || e.x > e.w || e.y > e.h;
		return true;
	}
	if (e.kind === "cancel") {
		// The browser took the press over: no click, no removal; a wire dragged off the edge comes back inside.
		c.x = Math.min(1, Math.max(0, c.x));
		c.y = Math.min(1, Math.max(0, c.y));
	} else if (s.out) {
		s.wires.splice(s.drag, 1);
	} else if (!s.moved) {
		c.q = -c.q;
	}
	s.drag = -1;
	s.out = false;
	return true;
}

export function wiresHandles(
	s: Wires,
	_p: unknown,
	size: { w: number; h: number },
): SimHandleSpot[] {
	return s.wires.map((c, i) => ({
		x: c.x * size.w,
		y: c.y * size.h,
		label: `Wire ${i + 1}, ${c.q > 0 ? "positive" : "negative"}: arrows move it, Enter flips its charge`,
	}));
}
