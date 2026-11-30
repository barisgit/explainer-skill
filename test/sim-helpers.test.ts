/* The Sim helpers' maths (kit integrate, field, heatmap), without a page. */
import { describe, expect, test } from "bun:test";
import {
	type Charge,
	fieldAt,
	fieldLines,
	potential,
} from "../skills/explainer/kit/components/field.ts";
import { rampBytes } from "../skills/explainer/kit/components/heatmap.ts";
import { rk4 } from "../skills/explainer/kit/components/integrate.ts";

describe("rk4", () => {
	type Spring = [x: number, v: number];
	const spring = (y: Spring): Spring => [y[1], -y[0]];

	test("follows a harmonic oscillator's closed form and keeps its energy", () => {
		let y: Spring = [1, 0];
		const dt = 1 / 60;
		const steps = 60 * 60;
		for (let i = 0; i < steps; i++) {
			y = rk4(spring, y, dt);
		}
		const t = steps * dt;
		expect(Math.abs(y[0] - Math.cos(t))).toBeLessThan(1e-7);
		expect(Math.abs(y[1] + Math.sin(t))).toBeLessThan(1e-7);
		expect(Math.abs((y[0] ** 2 + y[1] ** 2) / 2 - 0.5)).toBeLessThan(1e-9);
	});

	test("is fourth order: halving the step cuts the error about sixteenfold", () => {
		const error = (dt: number) => {
			let y: Spring = [1, 0];
			for (let i = 0; i < Math.round(2 / dt); i++) {
				y = rk4(spring, y, dt);
			}
			return Math.abs(y[0] - Math.cos(2));
		};
		const ratio = error(0.1) / error(0.05);
		expect(ratio).toBeGreaterThan(12);
		expect(ratio).toBeLessThan(20);
	});

	test("passes the time and leaves the state alone", () => {
		const y: [number] = [0];
		const next = rk4((_y, t): [number] => [2 * t], y, 1, 1);
		expect(next[0]).toBeCloseTo(3, 12);
		expect(y[0]).toBe(0);
	});

	test("takes a derivative as plain numbers for a tuple state, and a number[] state", () => {
		// The typecheck is the test: f returns number[], the step still returns the tuple.
		const accel = (y: number[]): number[] => [y[1] ?? 0, -(y[0] ?? 0)];
		const tuple: Spring = rk4(accel, [1, 0] as Spring, 0.1);
		const plain: number[] = rk4((y) => y.map((v) => -v), [1, 2, 3], 0.1);
		expect(tuple).toHaveLength(2);
		expect(plain.map((v) => +v.toFixed(4))).toEqual([0.9048, 1.8097, 2.7145]);
	});
});

describe("field", () => {
	const dipole: Charge[] = [
		{ x: 300, y: 200, q: 1 },
		{ x: 500, y: 200, q: -1 },
	];
	const box: [number, number, number, number] = [0, 0, 800, 400];

	test("the field points away from + and falls as 1/r² or 1/r", () => {
		const one = [{ x: 0, y: 0, q: 2 }];
		expect(fieldAt(one, 2, 0)[0]).toBeCloseTo(0.5, 12);
		expect(fieldAt(one, 2, 0, 1)[0]).toBeCloseTo(1, 12);
		expect(fieldAt([{ x: 0, y: 0, q: -1 }], 0, 1)[1]).toBeLessThan(0);
		expect(potential(one, 4, 0)).toBeCloseTo(0.5, 12);
		expect(potential(one, Math.E, 0, 1)).toBeCloseTo(-2, 12);
	});

	test("lines start on + and end on − or at the box's edge, along the field", () => {
		const lines = fieldLines(dipole, { box, r: 12 });
		for (const line of lines) {
			const [sx, sy] = line.points[0] ?? [0, 0];
			const [ex, ey] = line.points[line.points.length - 1] ?? [0, 0];
			if (line.from >= 0) {
				expect(line.from).toBe(0);
				expect(Math.hypot(sx - 300, sy - 200)).toBeCloseTo(12, 6);
			}
			if (line.to >= 0) {
				expect(line.to).toBe(1);
				expect(Math.hypot(ex - 500, ey - 200)).toBeCloseTo(12, 6);
			} else {
				expect(ex < 0 || ex > 800 || ey < 0 || ey > 400).toBe(true);
			}
			// Each step moves along the field, not against it.
			const [ax, ay, bx, by] = line.arrow;
			const [fx, fy] = fieldAt(dipole, (ax + bx) / 2, (ay + by) / 2);
			expect((bx - ax) * fx + (by - ay) * fy).toBeGreaterThan(0);
		}
		expect(lines.some((l) => l.from === 0 && l.to === 1)).toBe(true);
	});

	test("an equal and opposite pair's lines are mirror images", () => {
		const lines = fieldLines(dipole, { box, r: 12 });
		const ends = (from: number, to: number) => lines.filter((l) => l.from === from && l.to === to);
		expect(ends(0, -1).length).toBe(ends(-1, 1).length);
		expect(ends(0, 1).length + ends(0, -1).length).toBe(8);
		// The line out of + at an angle comes into − at the mirrored angle.
		for (const out of ends(0, -1)) {
			const [x, y] = out.points[3] ?? [0, 0];
			const mirrored = ends(-1, 1).some((l) => {
				const [mx, my] = l.points[l.points.length - 4] ?? [0, 0];
				return Math.hypot(mx - (800 - x), my - y) < 1e-6;
			});
			expect(mirrored).toBe(true);
		}
	});

	test("a charge carries lines in proportion to its size", () => {
		const lines = fieldLines(
			[
				{ x: 300, y: 200, q: 2 },
				{ x: 500, y: 200, q: -1 },
			],
			{ box, per: 6 },
		);
		expect(lines.filter((l) => l.from === 0).length).toBe(12);
		const into = lines.filter((l) => l.to === 1).length;
		expect(into).toBeGreaterThanOrEqual(5);
		expect(into).toBeLessThanOrEqual(8);
	});

	test("a line into a point where the field vanishes stops there", () => {
		const like: Charge[] = [
			{ x: 300, y: 200, q: 1 },
			{ x: 500, y: 200, q: 1 },
		];
		const lines = fieldLines(like, { box, per: 2, step: 2 });
		expect(lines.length).toBe(4);
		for (const line of lines) {
			expect(line.points.length).toBeLessThan(4 * 1200);
		}
	});
});

describe("heatmap's ramp", () => {
	const stops = [
		[0, 0, 255],
		[255, 255, 255],
		[255, 0, 0],
	];

	test("maps the range onto evenly spaced stops, clamping beyond", () => {
		const bytes = rampBytes([-1, -0.5, 0, 1, 7], [-1, 1], stops);
		expect([...bytes.slice(0, 4)]).toEqual([0, 0, 255, 255]);
		expect([...bytes.slice(4, 8)]).toEqual([128, 128, 255, 255]);
		expect([...bytes.slice(8, 12)]).toEqual([255, 255, 255, 255]);
		expect([...bytes.slice(12, 16)]).toEqual([255, 0, 0, 255]);
		expect([...bytes.slice(16, 20)]).toEqual([255, 0, 0, 255]);
	});

	test("leaves NaN clear and takes one stop as a flat colour", () => {
		const bytes = rampBytes([Number.NaN, 0.3], [0, 1], [[10, 20, 30]]);
		expect([...bytes]).toEqual([0, 0, 0, 0, 10, 20, 30, 255]);
	});
});
