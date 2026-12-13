"use client";
/* A plotted lab: two params, named readouts and presets, and a clock that flies the ball along the arc. The plot is drawn out to
   the canvas's start and top edges, so the transport row under it and the panel beside it stand on the plot's own edges. */
import type { SimValues, SimView } from "kit";

const RAD = Math.PI / 180;
const G = 9.8;

/** The throw's flight time, range and top height, in seconds and metres. */
export function throwAt(p: SimValues) {
	const { angle = 30, speed = 15 } = p;
	const vx = speed * Math.cos(angle * RAD);
	const vy = speed * Math.sin(angle * RAD);
	return { vx, vy, time: (2 * vy) / G, range: (2 * vx * vy) / G, top: (vy * vy) / (2 * G) };
}
export type Throw = ReturnType<typeof throwAt> & { t: number };

/** The throw at time t: the ball waits at the end of its flight. */
export const throwNow = (t: number, p: SimValues): Throw => ({ ...throwAt(p), t });

export const throwReadout = (s: Throw) => ({
	Range: `${s.range.toFixed(1)} m`,
	Height: `${s.top.toFixed(1)} m`,
	"Flight time": `${s.time.toFixed(2)} s`,
});

export const throwRange = (s: Throw) => `${s.range.toFixed(1)} m`;

/** The ground lengths the figure spans, in metres, and the tick step on each: the scale changes only at these steps. */
const SPANS: [number, number][] = [
	[5, 1],
	[10, 2],
	[15, 5],
	[20, 5],
	[25, 5],
	[30, 10],
	[40, 10],
	[50, 10],
];
/** Room round the arc, in CSS pixels: the tick labels under the ground, the range's label over its end. */
const PAD = { left: 0, right: 28, top: 0, bottom: 30 };

/** The shortest span that holds the arc in a box `aspect` wide per unit of height (PAD.right keeps the range's label in). */
function spanFor(s: Throw, aspect: number): [number, number] {
	const need = Math.max(s.range, s.top * aspect);
	return SPANS.find(([span]) => span >= need) ?? [50, 10];
}

/** The arc over ground marked in metres, at the shortest of a few fixed spans that holds it, so a throw fills the figure. */
export function throwDraw(v: SimView, s: Throw) {
	const w = v.w - PAD.left - PAD.right;
	const h = v.h - PAD.top - PAD.bottom;
	const [span, step] = spanFor(s, w / h);
	const scale = w / span;
	const ground = v.h - PAD.bottom;
	const at = (x: number, y: number): [number, number] => [PAD.left + x * scale, ground - y * scale];
	v.line([at(0, 0), at(span, 0)], { color: "--rule", width: 1.5 });
	for (let m = 0; m <= span; m += step) {
		const [x] = at(m, 0);
		v.line(
			[
				[x, ground],
				[x, ground + 5],
			],
			{ color: "--rule", width: 1.5 },
		);
		const text = m === span ? `${m} m` : String(m);
		const align = m === 0 ? "left" : m === span ? "right" : "center";
		v.label(text, x, ground + 8, {
			align,
			baseline: "top",
			size: 12,
			color: "--muted",
		});
	}
	const arc: [number, number][] = [];
	for (let i = 0; i <= 60; i++) {
		const t = (s.time * i) / 60;
		arc.push(at(s.vx * t, s.vy * t - 0.5 * G * t * t));
	}
	v.line(arc, { width: 2 });
	const [x, y] = at(s.range, 0);
	v.dot(x, y, { r: 3, color: "--accent" });
	v.label(`${s.range.toFixed(1)} m`, x, y - 12, { baseline: "bottom", size: 12 });
	const flown = Math.min(s.t, s.time);
	const [bx, by] = at(s.vx * flown, s.vy * flown - 0.5 * G * flown * flown);
	v.dot(bx, by, { r: 6, color: "--accent" });
}
