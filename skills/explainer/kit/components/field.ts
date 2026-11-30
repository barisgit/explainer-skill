/* field: the electric field of point or line charges in a plane, its field lines and its potential, in your units (canvas CSS
   pixels draw them as they are).
   const charges = [{ x: 200, y: 150, q: 1 }, { x: 400, y: 150, q: -1 }];
   for (const line of fieldLines(charges, { box: [0, 0, view.w, view.h], r: 14 })) {
     view.line(line.points, { width: 1.25 });
     view.arrow(...line.arrow, { width: 1.25 });
   }
     Charge         { x, y, q }: q's sign is the charge's, its size how many lines it carries
     fieldLines     (charges, { box: [x0, y0, x1, y1], r, per, step, falloff }) => lines, each { points, from, to, arrow }:
                    per (8) lines per unit of q start evenly around each + charge, r (a 60th of the box's diagonal) out from its
                    centre, and run along the field until they reach a − charge's r (snapped onto it), stop where the field
                    vanishes, or leave the box; a − charge also gets the lines that arrive from outside the box, so every
                    charge has about per·|q| lines and their density follows the field's strength. from and to are indices
                    into charges, -1 for the box's edge; arrow is [x0, y0, x1, y1] a step either side of the line's middle,
                    for the pen's arrow. step (a 400th of the diagonal) is the tracing's step; falloff 2 (point charges, E ∝
                    1/r²) or 1 (charged wires seen end on, E ∝ 1/r)
     fieldAt        (charges, x, y, falloff?) => [ex, ey], constants dropped
     potential      (charges, x, y, falloff?) => Σ q/r (falloff 2) or −Σ q·ln r (falloff 1); kit heatmap paints it
   Tracing costs about 2·per·Σ|q|·(diagonal / step) field evaluations: a few milliseconds, so trace again as a charge is
   dragged, but keep the lines while nothing moved. Pure maths: no page needed. */
import { rk4 } from "./integrate.ts";

export interface Charge {
	x: number;
	y: number;
	q: number;
}

/** A field line, along the field: its points, the charges it runs from and to (-1: the box's edge) and an arrow at its middle. */
export interface FieldLine {
	points: [number, number][];
	from: number;
	to: number;
	arrow: [number, number, number, number];
}

export interface FieldLineOptions {
	box: [x0: number, y0: number, x1: number, y1: number];
	r?: number;
	per?: number;
	step?: number;
	falloff?: 1 | 2;
}

/** The field at (x, y), constants dropped. */
export function fieldAt(charges: Charge[], x: number, y: number, falloff = 2): [number, number] {
	let ex = 0;
	let ey = 0;
	for (const c of charges) {
		const dx = x - c.x;
		const dy = y - c.y;
		const d2 = dx * dx + dy * dy || 1e-12;
		const s = c.q / (falloff === 1 ? d2 : d2 * Math.sqrt(d2));
		ex += s * dx;
		ey += s * dy;
	}
	return [ex, ey];
}

/** The potential at (x, y), constants dropped: Σ q/r, or −Σ q·ln r for line charges. */
export function potential(charges: Charge[], x: number, y: number, falloff = 2): number {
	let v = 0;
	for (const c of charges) {
		const d = Math.hypot(x - c.x, y - c.y) || 1e-12;
		v += falloff === 1 ? -c.q * Math.log(d) : c.q / d;
	}
	return v;
}

/** What one trace needs: the charges, the box, and the options resolved. */
interface Tracing {
	charges: Charge[];
	box: FieldLineOptions["box"];
	r: number;
	step: number;
	falloff: number;
}

/** The index of the charge of sign `sign` whose r (x, y) is inside, or -1. */
function caught(t: Tracing, x: number, y: number, sign: number): number {
	return t.charges.findIndex((c) => Math.sign(c.q) === sign && Math.hypot(x - c.x, y - c.y) < t.r);
}

const outside = ([x0, y0, x1, y1]: Tracing["box"], x: number, y: number) =>
	x < Math.min(x0, x1) || x > Math.max(x0, x1) || y < Math.min(y0, y1) || y > Math.max(y0, y1);

/**
 * The line from charge `from` at `angle`, followed along the field (dir 1) or against it (dir -1) until it reaches a charge of
 * the other sign, the field reverses under it (a point where it vanishes) or it leaves the box: its points and where it ended.
 */
function trace(t: Tracing, from: number, angle: number, dir: 1 | -1) {
	const c = t.charges[from] as Charge;
	const points: [number, number][] = [[c.x + t.r * Math.cos(angle), c.y + t.r * Math.sin(angle)]];
	const along = ([x, y]: [number, number]): [number, number] => {
		const [ex, ey] = fieldAt(t.charges, x, y, t.falloff);
		const m = Math.hypot(ex, ey) || 1;
		return [(dir * ex) / m, (dir * ey) / m];
	};
	const [x0, y0, x1, y1] = t.box;
	const most = (4 * (Math.abs(x1 - x0) + Math.abs(y1 - y0))) / t.step;
	let last = along(points[0] as [number, number]);
	for (let i = 0; i < most; i++) {
		const [x, y] = rk4(along, points[points.length - 1] as [number, number], t.step);
		const to = caught(t, x, y, -dir);
		if (to >= 0) {
			const end = t.charges[to] as Charge;
			const d = Math.hypot(x - end.x, y - end.y) || 1;
			points.push([end.x + ((x - end.x) / d) * t.r, end.y + ((y - end.y) / d) * t.r]);
			return { points, end: to };
		}
		points.push([x, y]);
		const now = along([x, y]);
		if (outside(t.box, x, y) || now[0] * last[0] + now[1] * last[1] < -0.5) {
			break;
		}
		last = now;
	}
	return { points, end: -1 };
}

/** A short piece of the line about its middle, for an arrowhead. */
function middle(points: [number, number][]): FieldLine["arrow"] {
	const m = Math.floor(points.length / 2);
	const [ax, ay] = points[Math.max(0, m - 1)] ?? [0, 0];
	const [bx, by] = points[Math.min(points.length - 1, m + 1)] ?? [ax, ay];
	return [ax, ay, bx, by];
}

/** The field lines of `charges`: from each + charge, and from outside the box onto each − charge. */
export function fieldLines(charges: Charge[], options: FieldLineOptions): FieldLine[] {
	const [x0, y0, x1, y1] = options.box;
	const diagonal = Math.hypot(x1 - x0, y1 - y0);
	const t: Tracing = {
		charges,
		box: options.box,
		r: options.r ?? diagonal / 60,
		step: options.step ?? diagonal / 400,
		falloff: options.falloff ?? 2,
	};
	const per = options.per ?? 8;
	const lines: FieldLine[] = [];
	charges.forEach((c, i) => {
		const n = Math.round(per * Math.abs(c.q));
		for (let k = 0; k < n && c.q !== 0; k++) {
			const angle = ((k + 0.5) / n) * 2 * Math.PI;
			const { points, end } = trace(t, i, angle, c.q > 0 ? 1 : -1);
			// A − charge's line that reaches a + charge is one of that charge's own, traced already.
			if (c.q > 0) {
				lines.push({ points, from: i, to: end, arrow: middle(points) });
			} else if (end < 0) {
				points.reverse();
				lines.push({ points, from: -1, to: i, arrow: middle(points) });
			}
		}
	});
	return lines;
}
