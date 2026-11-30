"use client";
/*
 * A double pendulum for kit Sim's lab: kit's rk4 on both arms, and a twin started a hair apart in the accent, so the panel can
 * show chaos as a number growing. Each bob is its start angle's knob, the size it is drawn.
 */
import { rk4, type SimHandle, type SimPoint, type SimValues, type SimView } from "kit";

/** Angles from straight down (rad) and their rates (rad/s): upper, lower, then the twin's. */
type Arms = [number, number, number, number];
export interface Swing {
	main: Arms;
	twin: Arms;
	/** The main lower bob's last places, in metres from the pivot, newest last. */
	trail: [number, number][];
	steps: number;
}

const RAD = Math.PI / 180;
const TRAIL = 90;
const deg = (a: number) => ((((a / RAD + 180) % 360) + 360) % 360) - 180;

/** The arms' rates of change under gravity and a damping proportional to each arm's rate. */
function slope([a1, w1, a2, w2]: Arms, p: SimValues): Arms {
	const { m1 = 1, m2 = 1, l1 = 1, l2 = 1, g = 9.8, damping = 0 } = p;
	const d = a1 - a2;
	const den = 2 * m1 + m2 - m2 * Math.cos(2 * d);
	const top =
		-g * (2 * m1 + m2) * Math.sin(a1) -
		m2 * g * Math.sin(a1 - 2 * a2) -
		2 * Math.sin(d) * m2 * (w2 * w2 * l2 + w1 * w1 * l1 * Math.cos(d));
	const low =
		2 *
		Math.sin(d) *
		(w1 * w1 * l1 * (m1 + m2) + g * (m1 + m2) * Math.cos(a1) + w2 * w2 * l2 * m2 * Math.cos(d));
	return [w1, top / (l1 * den) - damping * w1, w2, low / (l2 * den) - damping * w2];
}

/** The bobs' places in metres from the pivot, y down. */
function bobs([a1, , a2]: Arms, p: SimValues) {
	const { l1 = 1, l2 = 1 } = p;
	const x1 = l1 * Math.sin(a1);
	const y1 = l1 * Math.cos(a1);
	return { x1, y1, x2: x1 + l2 * Math.sin(a2), y2: y1 + l2 * Math.cos(a2) };
}

export const swingInit = (p: SimValues): Swing => {
	const main: Arms = [(p.th1 ?? 0) * RAD, 0, (p.th2 ?? 0) * RAD, 0];
	return { main, twin: [main[0], 0, main[2] + (p.apart ?? 0) * RAD, 0], trail: [], steps: 0 };
};

export function swingStep(s: Swing, dt: number, p: SimValues) {
	s.main = rk4((y) => slope(y, p), s.main, dt);
	s.twin = rk4((y) => slope(y, p), s.twin, dt);
	s.steps++;
	if (s.steps % 4 === 0) {
		const { x2, y2 } = bobs(s.main, p);
		s.trail.push([x2, y2]);
		if (s.trail.length > TRAIL) {
			s.trail.shift();
		}
	}
}

/** Energy above the bobs hanging at rest, in joules. */
function energy([a1, w1, a2, w2]: Arms, p: SimValues): number {
	const { m1 = 1, m2 = 1, l1 = 1, l2 = 1, g = 9.8 } = p;
	const { y1, y2 } = bobs([a1, w1, a2, w2], p);
	const kinetic =
		0.5 * m1 * l1 * l1 * w1 * w1 +
		0.5 * m2 * (l1 * l1 * w1 * w1 + l2 * l2 * w2 * w2 + 2 * l1 * l2 * w1 * w2 * Math.cos(a1 - a2));
	return kinetic + m1 * g * (l1 - y1) + m2 * g * (l1 + l2 - y2);
}

/** How far apart the two lower bobs are, in metres. */
function apart(s: Swing, p: SimValues): number {
	const a = bobs(s.main, p);
	const b = bobs(s.twin, p);
	return Math.hypot(a.x2 - b.x2, a.y2 - b.y2);
}

const distance = (m: number) =>
	m < 0.01
		? `${(m * 1000).toFixed(m < 0.001 ? 2 : 1)} mm`
		: m < 1
			? `${(m * 100).toFixed(1)} cm`
			: `${m.toFixed(2)} m`;

export const swingReadout = (s: Swing, p: SimValues) => ({
	"Upper angle": `${deg(s.main[0]).toFixed(0)}°`,
	"Lower angle": `${deg(s.main[2]).toFixed(0)}°`,
	Energy: `${energy(s.main, p).toFixed(1)} J`,
	"Twin apart": p.apart ? distance(apart(s, p)) : "off",
});

/** Twin apart first: the trace's story is that gap growing. Height rather than angle, which jumps at ±180°. */
export const swingTrace = (s: Swing, p: SimValues) => ({
	"Twin apart": apart(s, p),
	"Lower height": (p.l1 ?? 1) + (p.l2 ?? 1) - bobs(s.main, p).y2,
	Energy: energy(s.main, p),
});

/** The bobs' radii in pixels, by their masses: what is drawn and what the reader takes. */
const radius = (m = 1) => 5 + 4 * Math.sqrt(m);

/**
 * The pivot and the pixels per metre. Both arms at their longest, hanging, reach near the bottom; the pivot sits a little above
 * the middle, which leaves room over it for the highest a pendulum started at rest can climb (the lower bob about 1.6 m up at
 * the default lengths), and for its full width either side.
 */
function frame(w: number, h: number) {
	return { px: w / 2, py: 0.42 * h, scale: Math.min(0.54 * h, 0.47 * w) / 2.4 };
}

function pendulum(v: SimView, arms: Arms, p: SimValues, color: string, alpha: number) {
	const { px, py, scale } = frame(v.w, v.h);
	const { x1, y1, x2, y2 } = bobs(arms, p);
	const at = (x: number, y: number): [number, number] => [px + x * scale, py + y * scale];
	v.line([at(0, 0), at(x1, y1), at(x2, y2)], { color, width: 2, alpha });
	v.dot(...at(x1, y1), { r: radius(p.m1), color, alpha });
	v.dot(...at(x2, y2), { r: radius(p.m2), color, alpha });
}

export function swingDraw(v: SimView, s: Swing, p: SimValues) {
	const { px, py, scale } = frame(v.w, v.h);
	// The trail fades toward its oldest end in a few steps of alpha.
	const points = s.trail.map(([x, y]): [number, number] => [px + x * scale, py + y * scale]);
	const chunk = Math.ceil(TRAIL / 6);
	for (let i = 0; i < points.length - 1; i += chunk) {
		v.line(points.slice(i, i + chunk + 1), {
			color: "--muted",
			width: 1.5,
			alpha: 0.15 + (0.5 * i) / TRAIL,
		});
	}
	v.line(
		[
			[px - 14, py],
			[px + 14, py],
		],
		{ color: "--muted", width: 2 },
	);
	if (p.apart) {
		pendulum(v, s.twin, p, "--accent", 0.9);
	}
	pendulum(v, s.main, p, "--ink", 1);
	v.dot(px, py, { r: 3, color: "--ink" });
}

/** Each bob is its start angle's knob: dragging one sets where the pendulum starts, from where both arms are now. */
export function swingKnobs(s: Swing, p: SimValues, v: SimView): SimHandle[] {
	const { px, py, scale } = frame(v.w, v.h);
	const { x1, y1, x2, y2 } = bobs(s.main, p);
	return [
		{ param: "th1", x: px + x1 * scale, y: py + y1 * scale, r: radius(p.m1), label: "Upper bob" },
		{ param: "th2", x: px + x2 * scale, y: py + y2 * scale, r: radius(p.m2), label: "Lower bob" },
	];
}

export function swingDrag(s: Swing, id: string, to: SimPoint, p: SimValues): SimValues {
	const { px, py, scale } = frame(to.w, to.h);
	const { x1, y1 } = bobs(s.main, p);
	const upper = Math.atan2(to.x - px, to.y - py) / RAD;
	const lower = Math.atan2(to.x - (px + x1 * scale), to.y - (py + y1 * scale)) / RAD;
	return id === "th1" ? { th1: upper, th2: deg(s.main[2]) } : { th1: deg(s.main[0]), th2: lower };
}
