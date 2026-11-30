"use client";
/* The smallest lab: no clock, two params, named readouts and presets; Reset shows once the reader changes something. */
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
export type Throw = ReturnType<typeof throwAt>;

export const throwReadout = (s: Throw) => ({
	Range: `${s.range.toFixed(1)} m`,
	Height: `${s.top.toFixed(1)} m`,
	"Flight time": `${s.time.toFixed(2)} s`,
});

/** The arc at a fixed scale (the fastest throw fits at any angle), ground and launcher at the bottom left. */
export function throwDraw(v: SimView, s: Throw) {
	const fastest = (20 * 20) / G;
	const scale = Math.min((v.w - 40) / fastest, (v.h - 56) / (fastest / 2));
	const at = (x: number, y: number): [number, number] => [20 + x * scale, v.h - 24 - y * scale];
	v.line([at(0, 0), [v.w - 20, v.h - 24]], { color: "--rule", width: 1.5 });
	const arc: [number, number][] = [];
	for (let i = 0; i <= 60; i++) {
		const t = (s.time * i) / 60;
		arc.push(at(s.vx * t, s.vy * t - 0.5 * G * t * t));
	}
	v.line(arc, { width: 2 });
	v.dot(...at(s.range, 0), { r: 5, color: "--accent" });
	const [x, y] = at(s.range, 0);
	v.label(`${s.range.toFixed(1)} m`, x, y - 12, { baseline: "bottom", size: 12 });
}
