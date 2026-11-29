"use client";
/* The opening figure: the graph with B → A's weight on a knob. Both algorithms run on every weight; the path Dijkstra reports is
   drawn in the accent, the shortest one in ink, and A carries both distances. Below −1 they part. */
import type { SimHandle, SimValues, SimView } from "kit";
import { bellmanFord, dijkstra, EDGES, type Edge, pathTo, TARGET } from "./model.ts";

/** The weights the knob offers for B → A, and where the page's graph has it. */
export const WEIGHTS = [-3, -2, -1, 0, 1, 2, 3];
export const WEIGHT_TEXTS = WEIGHTS.map((w) => String(w).replace("-", "−"));
export const START = EDGES.find(([a, b]) => a === "B" && b === "A")?.[2] ?? -2;

const signed = (n: number) => String(n).replace("-", "−");

/** The page's graph with B → A weighing w, and both answers on it. */
function solve(w: number) {
	const edges: Edge[] = EDGES.map(([a, b, x]) => [a, b, a === "B" && b === "A" ? w : x]);
	const d = dijkstra(edges);
	const b = bellmanFord(edges);
	return {
		edges,
		dijkstra: d.dist[TARGET] ?? 0,
		shortest: b.dist[TARGET] ?? 0,
		dPath: pathTo(d, TARGET),
		bPath: pathTo(b, TARGET),
	};
}

export const weightReadout = (_s: unknown, p: SimValues) => {
	const r = solve(p.w ?? START);
	return r.dijkstra === r.shortest
		? "Dijkstra is right"
		: `Dijkstra is off by ${r.dijkstra - r.shortest}`;
};

type Point = [number, number];

/** Where the nodes and the knob's rail sit in a w by h canvas: the graph, and the rail right of A with its name beside it,
    centred together both ways, the graph as large as the box allows (the readout's line kept free above). */
function layout(v: SimView) {
	const small = v.w < 600;
	const r = small ? 16 : 20;
	// Room over A's row for the two answers and the rail's top, and under B for its circle.
	const above = small ? 52 : 64;
	const readout = 28;
	const span = Math.min(v.w * (small ? 0.5 : 0.46), (v.h - readout - above - r - 12) / 0.42);
	const gap = small ? 56 : 96;
	const label = small ? 72 : 92;
	const left = (v.w - span - gap - label) / 2;
	const top = readout + above + (v.h - readout - above - span * 0.42 - r - 12) / 2;
	const node: Record<string, Point> = {
		S: [left, top],
		A: [left + span, top],
		B: [left + span / 2, top + span * 0.42],
	};
	const x = left + span + gap;
	return {
		node,
		r,
		rail: [x, top + span * 0.42, x, top - (small ? 36 : 56)] as const,
		small,
	};
}

function text(
	v: SimView,
	words: string,
	x: number,
	y: number,
	style: { color?: string; size?: number; weight?: number; align?: CanvasTextAlign } = {},
) {
	const { ctx, theme } = v;
	ctx.save();
	ctx.font = `${style.weight ?? 400} ${style.size ?? 14}px ${theme.font}`;
	ctx.textAlign = style.align ?? "center";
	ctx.textBaseline = "middle";
	ctx.lineJoin = "round";
	ctx.lineWidth = 4;
	ctx.strokeStyle = theme.color("--bg");
	ctx.strokeText(words, x, y);
	ctx.fillStyle = theme.color(style.color ?? "--ink");
	ctx.fillText(words, x, y);
	ctx.restore();
}

/** An edge from node to node, stopping at their rims, with its head and its weight on the side away from the graph's middle. */
function arrow(
	v: SimView,
	from: Point,
	to: Point,
	r: number,
	look: { color: string; width: number },
	weight: string,
	mid: Point,
) {
	const { ctx, theme } = v;
	const len = Math.hypot(to[0] - from[0], to[1] - from[1]);
	const ux = (to[0] - from[0]) / len;
	const uy = (to[1] - from[1]) / len;
	const tip: Point = [to[0] - ux * r, to[1] - uy * r];
	const head = 9 + look.width * 1.5;
	ctx.save();
	ctx.strokeStyle = ctx.fillStyle = theme.color(look.color);
	ctx.lineWidth = look.width;
	ctx.beginPath();
	ctx.moveTo(from[0] + ux * r, from[1] + uy * r);
	ctx.lineTo(tip[0] - ux * head * 0.8, tip[1] - uy * head * 0.8);
	ctx.stroke();
	ctx.beginPath();
	ctx.moveTo(...tip);
	ctx.lineTo(tip[0] - ux * head - uy * head * 0.45, tip[1] - uy * head + ux * head * 0.45);
	ctx.lineTo(tip[0] - ux * head + uy * head * 0.45, tip[1] - uy * head - ux * head * 0.45);
	ctx.fill();
	ctx.restore();
	const mx = (from[0] + to[0]) / 2;
	const my = (from[1] + to[1]) / 2;
	const side = Math.sign((mx - mid[0]) * -uy + (my - mid[1]) * ux) || -1;
	text(v, weight, mx - uy * 16 * side, my + ux * 16 * side, {
		color: look.width > 2 ? look.color : "--muted",
	});
}

const onPath = (path: string[], a: string, b: string) =>
	path.some((n, i) => n === a && path[i + 1] === b);

/** An edge's look: the answer Dijkstra gives in the accent when it is wrong, the shortest path in ink, the rest faint. */
function edgeLook(r: ReturnType<typeof solve>, a: string, b: string) {
	if (r.dijkstra !== r.shortest && onPath(r.dPath, a, b)) {
		return { color: "--accent", width: 3 };
	}
	return onPath(r.bPath, a, b)
		? { color: "--ink", width: 3 }
		: { color: "--rule-strong", width: 1.5 };
}

function node(v: SimView, id: string, [x, y]: Point, r: number, small: boolean) {
	const { ctx, theme } = v;
	ctx.save();
	ctx.fillStyle = theme.color("--bg");
	ctx.strokeStyle = theme.color("--muted");
	ctx.lineWidth = 1.5;
	ctx.beginPath();
	ctx.arc(x, y, r, 0, 2 * Math.PI);
	ctx.fill();
	ctx.stroke();
	ctx.restore();
	text(v, id, x, y, { size: small ? 14 : 16 });
}

/** Both distances over A, Dijkstra's in the accent, or one when they agree. */
function answers(v: SimView, r: ReturnType<typeof solve>, [x, y]: Point) {
	if (r.dijkstra === r.shortest) {
		text(v, `both ${signed(r.shortest)}`, x, y - 14, { weight: 600, size: 15 });
		return;
	}
	text(v, `Dijkstra ${signed(r.dijkstra)}`, x, y - 34, {
		color: "--accent",
		weight: 600,
		size: 15,
	});
	text(v, `shortest ${signed(r.shortest)}`, x, y - 14, { weight: 600, size: 15 });
}

export function weightDraw(v: SimView, _s: unknown, p: SimValues) {
	const w = p.w ?? START;
	const r = solve(w);
	const L = layout(v);
	const at = (id: string): Point => L.node[id] ?? [0, 0];
	const mid: Point = [(at("S")[0] + at("A")[0]) / 2, (at("S")[1] + at("B")[1]) / 2];
	for (const [a, b, x] of r.edges) {
		arrow(v, at(a), at(b), L.r, edgeLook(r, a, b), signed(x), mid);
	}
	for (const id of ["S", "A", "B"]) {
		node(v, id, at(id), L.r, L.small);
	}
	const [ax, ay] = at("A");
	answers(v, r, [ax, ay - L.r]);
	rail(v, L.rail, w);
}

/** The knob's rail: a tick per weight, in the accent where Dijkstra is wrong, its ends named and the chosen weight beside the knob. */
function rail(v: SimView, [x, y0, , y1]: readonly [number, number, number, number], w: number) {
	const { ctx, theme } = v;
	ctx.save();
	ctx.strokeStyle = theme.color("--rule-strong");
	ctx.lineWidth = 1;
	ctx.beginPath();
	ctx.moveTo(x, y0);
	ctx.lineTo(x, y1);
	ctx.stroke();
	for (const [i, weight] of WEIGHTS.entries()) {
		const y = y0 + ((y1 - y0) * i) / (WEIGHTS.length - 1);
		const r = solve(weight);
		ctx.strokeStyle = theme.color(r.dijkstra !== r.shortest ? "--accent" : "--rule-strong");
		ctx.lineWidth = 1.5;
		ctx.beginPath();
		ctx.moveTo(x - 5, y);
		ctx.lineTo(x + 5, y);
		ctx.stroke();
	}
	ctx.restore();
	const i = WEIGHTS.indexOf(w);
	const y = y0 + ((y1 - y0) * Math.max(0, i)) / (WEIGHTS.length - 1);
	text(v, `B → A: ${signed(w)}`, x + 22, y, { align: "left", weight: 600, color: "--ink" });
	for (const [end, yy] of [
		[WEIGHTS[0] ?? 0, y0],
		[WEIGHTS.at(-1) ?? 0, y1],
	] as const) {
		if (end !== w) {
			text(v, signed(end), x + 14, yy, { align: "left", size: 12, color: "--muted" });
		}
	}
}

export function weightKnobs(_s: unknown, _p: SimValues, v: SimView): SimHandle[] {
	const [x0, y0, x1, y1] = layout(v).rail;
	return [{ param: "w", rail: [x0, y0, x1, y1], tone: "accent" }];
}
