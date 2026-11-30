"use client";
/* An electric-field lab: a light test charge launched among two fixed charges, moved by kit integrate's rk4, over the charges'
   field lines (kit field) and potential (kit heatmap). Lengths are metres in a 1.6 m by 1 m box, the test charge has 1 kg, and
   the force is softened within a few centimetres of a charge, so dragging a charge onto the path never flings it to infinity. */
import {
	type Charge,
	fieldLines,
	heatmap,
	potential,
	rk4,
	type SimHandle,
	type SimPoint,
	type SimValues,
	type SimView,
	type Tone,
} from "kit";

const W = 1.6;
const H = 1;
/** Coulomb's constant for this box: an orbit 0.3 m from a −3 takes a few seconds. */
const K = 0.016;
/** The softening length, and the distance at which an attracting charge takes the test charge in. */
const SOFT = 0.03;
const CAPTURE = 0.04;
/** How long a path the figure keeps, in seconds of simulation. */
const TRAIL_S = 5;
const RAD = Math.PI / 180;

type Phase = [x: number, y: number, vx: number, vy: number];
export interface Flight {
	y: Phase;
	trail: [number, number][];
	status: "flying" | "captured" | "escaped";
	steps: number;
	/** The energy as it was taken in: the charge keeps it, and the readout and trace hold it. */
	held?: number;
}

/** The two fixed charges, from the params: places in metres, y down. */
const sources = (p: SimValues): Charge[] => [
	{ x: p.x1 ?? 1.05, y: p.y1 ?? 0.5, q: p.q1 ?? -3 },
	{ x: p.x2 ?? 0.3, y: p.y2 ?? 0.5, q: p.q2 ?? 1 },
];

/** The softened force per kilogram on the test charge at (x, y), and its potential energy there. */
function pull(cs: Charge[], qt: number, x: number, y: number) {
	let ax = 0;
	let ay = 0;
	let u = 0;
	for (const c of cs) {
		const dx = x - c.x;
		const dy = y - c.y;
		const d2 = dx * dx + dy * dy + SOFT * SOFT;
		const d = Math.sqrt(d2);
		const s = (K * qt * c.q) / (d2 * d);
		ax += s * dx;
		ay += s * dy;
		u += (K * qt * c.q) / d;
	}
	return { ax, ay, u };
}

export function flightInit(p: SimValues): Flight {
	const a = (p.angle ?? 0) * RAD;
	const v = p.speed ?? 0.3;
	const x = p.lx ?? 1.05;
	const y = p.ly ?? 0.2;
	return {
		y: [x, y, v * Math.cos(a), -v * Math.sin(a)],
		trail: [[x, y]],
		status: "flying",
		steps: 0,
	};
}

/** Whether an attracting charge has taken the test charge in, or it has left the box. */
function settle(s: Flight, p: SimValues, cs: Charge[], qt: number) {
	const [x, y] = s.y;
	const taken = cs.find((c) => c.q * qt < 0 && Math.hypot(x - c.x, y - c.y) < CAPTURE);
	if (taken) {
		s.held = energyOf(s, p);
		s.status = "captured";
		s.y = [x, y, 0, 0];
	} else if (x < -0.1 || x > W + 0.1 || y < -0.1 || y > H + 0.1) {
		s.status = "escaped";
	}
}

export function flightStep(s: Flight, dt: number, p: SimValues) {
	if (s.status !== "flying") {
		return;
	}
	const cs = sources(p);
	const qt = p.qt ?? 1;
	s.y = rk4(
		([x, y, vx, vy]: Phase): Phase => {
			const { ax, ay } = pull(cs, qt, x, y);
			return [vx, vy, ax, ay];
		},
		s.y,
		dt,
	);
	settle(s, p, cs, qt);
	s.steps++;
	if (s.steps % 2 === 0) {
		s.trail.push([s.y[0], s.y[1]]);
		if (s.trail.length > TRAIL_S * 30) {
			s.trail.shift();
		}
	}
}

const speedOf = (s: Flight) => Math.hypot(s.y[2], s.y[3]);
const energyOf = (s: Flight, p: SimValues) =>
	s.held ?? 0.5 * speedOf(s) ** 2 + pull(sources(p), p.qt ?? 1, s.y[0], s.y[1]).u;
const distanceOf = (s: Flight, p: SimValues) => {
	const [c] = sources(p);
	return c ? Math.hypot(s.y[0] - c.x, s.y[1] - c.y) : 0;
};
const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : "0");

export const flightReadout = (s: Flight, p: SimValues) => ({
	"Net charge": signed((p.q1 ?? -3) + (p.q2 ?? 1)),
	Path: s.status === "flying" ? "in flight" : s.status === "captured" ? "captured" : "escaped",
	Speed: `${speedOf(s).toFixed(2)} m/s`,
	"From charge 1": `${distanceOf(s, p).toFixed(2)} m`,
	Energy: `${(energyOf(s, p) * 1000).toFixed(1)} mJ`,
});

export const flightTrace = (s: Flight, p: SimValues) => ({
	"From charge 1": distanceOf(s, p),
	Speed: speedOf(s),
	Energy: energyOf(s, p) * 1000,
});

/** Metres to canvas pixels: the box as large as fits, centred. */
function frame(w: number, h: number) {
	const scale = Math.min(w / W, h / H);
	return { scale, ox: (w - W * scale) / 2, oy: (h - H * scale) / 2 };
}
const toPx = (f: ReturnType<typeof frame>, x: number, y: number): [number, number] => [
	f.ox + x * f.scale,
	f.oy + y * f.scale,
];

/** A charge's disc: larger for a larger charge. */
export const radius = (q: number) => 10 + 3 * Math.abs(q);

/** The field lines, traced again only when a charge or the canvas changed. */
let traced = { key: "", lines: [] as ReturnType<typeof fieldLines> };
function fieldOf(v: SimView, px: Charge[]) {
	const key = JSON.stringify([v.w, v.h, px]);
	if (traced.key !== key) {
		const shown = px.filter((c) => c.q !== 0);
		traced = { key, lines: fieldLines(shown, { box: [0, 0, v.w, v.h], r: 14, per: 4 }) };
	}
	return traced.lines;
}

function drawField(v: SimView, px: Charge[]) {
	const k = 0.06 * Math.min(v.w, v.h);
	heatmap(v, (x, y) => Math.tanh(potential(px, x, y) * k), {
		range: [-1, 1],
		colors: ["--info", "--bg", "--accent"],
		alpha: 0.38,
	});
	for (const line of fieldOf(v, px)) {
		v.line(line.points, { width: 1, alpha: 0.45 });
		v.arrow(...line.arrow, { width: 1, alpha: 0.6 });
	}
}

/** The path, fading toward its oldest end. */
function drawPath(v: SimView, s: Flight, f: ReturnType<typeof frame>) {
	const pts = s.trail.map(([x, y]) => toPx(f, x, y));
	const chunk = 15;
	for (let i = 0; i < pts.length - 1; i += chunk) {
		v.line(pts.slice(i, i + chunk + 1), {
			color: "--warn",
			width: 2.5,
			alpha: 0.25 + (0.75 * (i + chunk)) / Math.max(pts.length, chunk),
		});
	}
}

function drawCharge(v: SimView, [x, y]: [number, number], q: number) {
	const tone = q > 0 ? "--accent" : q < 0 ? "--info" : "--muted";
	v.dot(x, y, { r: radius(q), fill: tone });
	v.label(signed(q), x, y + 1, { color: "--bg", size: 15, weight: 600, halo: false });
}

/** The launcher: a ring where the test charge starts, and its launch velocity as a dashed arrow. */
function drawLauncher(v: SimView, p: SimValues, f: ReturnType<typeof frame>) {
	const [x, y] = toPx(f, p.lx ?? 1.05, p.ly ?? 0.2);
	const a = (p.angle ?? 0) * RAD;
	const len = (p.speed ?? 0.3) * 0.5 * f.scale;
	v.arrow(x, y, x + len * Math.cos(a), y - len * Math.sin(a), { color: "--warn", dash: [4, 3] });
	v.dot(x, y, { r: 7, color: "--warn", fill: "--bg", width: 2 });
}

export function flightDraw(v: SimView, s: Flight, p: SimValues) {
	const f = frame(v.w, v.h);
	const cs = sources(p);
	const px = cs.map((c) => {
		const [x, y] = toPx(f, c.x, c.y);
		return { x, y, q: c.q };
	});
	drawField(v, px);
	drawLauncher(v, p, f);
	drawPath(v, s, f);
	cs.forEach((c, i) => {
		drawCharge(v, [px[i]?.x ?? 0, px[i]?.y ?? 0], c.q);
	});
	const [tx, ty] = toPx(f, s.y[0], s.y[1]);
	if (s.status !== "captured") {
		v.dot(tx, ty, { r: 8, fill: "--warn" });
		v.label((p.qt ?? 1) > 0 ? "+" : "−", tx, ty + 1, {
			color: "--bg",
			size: 13,
			weight: 700,
			halo: false,
		});
	}
}

/** Both charges and the launcher are knobs: each sets its place's two params. */
export function flightKnobs(_s: Flight, p: SimValues, v: SimView): SimHandle[] {
	const f = frame(v.w, v.h);
	const [a, b] = sources(p);
	const at = (x: number, y: number) => {
		const [kx, ky] = toPx(f, x, y);
		return { x: kx, y: ky };
	};
	return [
		{
			id: "c1",
			...at(a?.x ?? 0, a?.y ?? 0),
			label: "Charge 1",
			tone: tone(a?.q),
			r: radius(a?.q ?? 0),
		},
		{
			id: "c2",
			...at(b?.x ?? 0, b?.y ?? 0),
			label: "Charge 2",
			tone: tone(b?.q),
			r: radius(b?.q ?? 0),
		},
		{ id: "launch", ...at(p.lx ?? 1.05, p.ly ?? 0.2), label: "Launch point", tone: "warn", r: 7 },
	];
}

const tone = (q = 0): Tone => (q > 0 ? "accent" : q < 0 ? "info" : "ok");

const PLACES: Record<string, [string, string]> = {
	c1: ["x1", "y1"],
	c2: ["x2", "y2"],
	launch: ["lx", "ly"],
};

/** A knob dragged: its place, in metres inside the box, as its two params. */
export function flightDrag(_s: Flight, id: string, to: SimPoint): SimValues | undefined {
	const names = PLACES[id];
	if (!names) {
		return undefined;
	}
	const f = frame(to.w, to.h);
	const clamp = (u: number, hi: number) => Math.min(hi - 0.05, Math.max(0.05, u));
	return {
		[names[0]]: clamp((to.x - f.ox) / f.scale, W),
		[names[1]]: clamp((to.y - f.oy) / f.scale, H),
	};
}
