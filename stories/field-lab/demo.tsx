"use client";
/* The Sim helpers in a Sim: charges the reader drags, their field lines (kit field) over the potential (kit heatmap), and a light
   charge thrown past them, moved by kit integrate's rk4. */
import {
	type Charge,
	type FieldLine,
	fieldAt,
	fieldLines,
	heatmap,
	potential,
	rk4,
	Sim,
	type SimHandle,
	type SimPoint,
	type SimView,
} from "kit";

/** The charges' places as fractions of the canvas, so a resize keeps the arrangement. */
type Field = { charges: Charge[] };

/** The arrangements the states open on. */
const SETUPS: Record<string, Charge[]> = {
	dipole: [
		{ x: 0.36, y: 0.5, q: 1 },
		{ x: 0.64, y: 0.5, q: -1 },
	],
	uneven: [
		{ x: 0.3, y: 0.55, q: 2 },
		{ x: 0.68, y: 0.35, q: -1 },
	],
	three: [
		{ x: 0.3, y: 0.4, q: 1 },
		{ x: 0.7, y: 0.4, q: 1 },
		{ x: 0.5, y: 0.72, q: -2 },
	],
};

/** A charge's disc: larger for a larger charge. */
const radius = (q: number) => 11 + 3 * Math.abs(q);

const inPixels = (charges: Charge[], v: { w: number; h: number }): Charge[] =>
	charges.map((c) => ({ x: c.x * v.w, y: c.y * v.h, q: c.q }));

/** The potential squashed into -1..1 for the ramp: about half way at a fifth of the canvas from a unit charge. */
function paintPotential(v: SimView, charges: Charge[]) {
	const k = 0.11 * Math.min(v.w, v.h);
	heatmap(v, (x, y) => Math.tanh(potential(charges, x, y) * k), {
		range: [-1, 1],
		colors: ["--info", "--bg", "--accent"],
		alpha: 0.4,
	});
}

/** Each Sim's field lines, traced again only when a charge or the canvas moved. */
const traced = new WeakMap<object, { key: string; lines: FieldLine[] }>();
function lines(v: SimView, owner: object, charges: Charge[], per = 8) {
	const key = JSON.stringify([v.w, v.h, charges]);
	let found = traced.get(owner);
	if (found?.key !== key) {
		found = { key, lines: fieldLines(charges, { box: [0, 0, v.w, v.h], r: 14, per }) };
		traced.set(owner, found);
	}
	for (const line of found.lines) {
		v.line(line.points, { width: 1.25, alpha: 0.7 });
		v.arrow(...line.arrow, { width: 1.25 });
	}
}

/** Each charge as a disc in its sign's colour, the sign on it. */
function discs(v: SimView, charges: Charge[]) {
	for (const c of charges) {
		v.dot(c.x, c.y, { r: radius(c.q), fill: c.q > 0 ? "--accent" : "--info" });
		const sign = `${c.q > 0 ? "+" : "−"}${Math.abs(c.q) === 1 ? "" : Math.abs(c.q)}`;
		v.label(sign, c.x, c.y + 1, { color: "--bg", size: 15, weight: 600, halo: false });
	}
}

const drawField = (v: SimView, s: Field) => {
	const charges = inPixels(s.charges, v);
	paintPotential(v, charges);
	lines(v, s, charges);
	discs(v, charges);
};

const charged = (s: Field): SimHandle[] =>
	s.charges.map((c, i) => ({
		id: `c${i}`,
		x: c.x,
		y: c.y,
		label: `${c.q > 0 ? "Positive" : "Negative"} charge ${i + 1}`,
		tone: c.q > 0 ? "accent" : "info",
		// r: radius(c.q), once Sim's handles take the drawn part's radius (feat/sim-lab).
	}));

const clamp = (u: number) => Math.min(0.96, Math.max(0.04, u));

function dragCharge(s: Field, id: string, to: SimPoint) {
	const c = s.charges[Number(id.slice(1))];
	if (c) {
		c.x = clamp(to.x / to.w);
		c.y = clamp(to.y / to.h);
	}
}

/** Draggable charges over their potential, with their field lines. */
export function FieldDemo({ id, setup }: { id: string; setup: keyof typeof SETUPS }) {
	return (
		<Sim<Field>
			id={id}
			label="Charges and their field lines"
			init={() => ({ charges: (SETUPS[setup] ?? []).map((c) => ({ ...c })) })}
			draw={drawField}
			handles={(s, _p, v) => charged({ charges: inPixels(s.charges, v) })}
			drag={dragCharge}
		/>
	);
}

/** World units for the throw: the canvas is 2 wide and 1 high, so the motion keeps its shape at any size. */
const FIXED: Charge[] = [
	{ x: 0.3, y: 0.5, q: 1 },
	{ x: 1.2, y: 0.5, q: -4 },
];
/** The light charge's place and velocity, and where it has been. */
type Throw = { y: [x: number, y: number, vx: number, vy: number]; trail: [number, number][] };
const PULL = 0.01;

const accel = ([x, y, vx, vy]: Throw["y"]): Throw["y"] => {
	const [ex, ey] = fieldAt(FIXED, x, y);
	return [vx, vy, PULL * ex, PULL * ey];
};

const throwInit = (): Throw => ({ y: [1.2, 0.2, 0.25, 0], trail: [] });

function throwStep(s: Throw, dt: number) {
	s.y = rk4(accel, s.y, dt);
	s.trail.push([s.y[0], s.y[1]]);
	if (s.trail.length > 900) {
		s.trail.shift();
	}
}

function drawThrow(v: SimView, s: Throw) {
	const u = v.w / 2;
	const charges = FIXED.map((c) => ({ x: c.x * u, y: c.y * u, q: c.q }));
	paintPotential(v, charges);
	lines(v, s, charges, 3);
	v.line(
		s.trail.map(([x, y]) => [x * u, y * u]),
		{ color: "--warn", width: 2 },
	);
	discs(v, charges);
	v.dot(s.y[0] * u, s.y[1] * u, { r: 6, fill: "--warn" });
}

/** A light + charge thrown around the −4, its orbit turning as the +1 pulls it aside, moved by rk4. */
export function ThrowDemo({ id }: { id: string }) {
	return (
		<Sim<Throw>
			id={id}
			label="A light charge thrown past a pair of charges"
			init={throwInit}
			step={throwStep}
			still={8}
			aspect={2}
			draw={drawThrow}
			readout={(s) => `speed ${Math.hypot(s.y[2], s.y[3]).toFixed(2)}`}
		/>
	);
}
