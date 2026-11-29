/* The line every figure on the page draws: lossless, one-way delay T, length 1 (x = 0 at the source, 1 at the load), time in T.
   The source launches V+ through its resistance Rs; the load reflects ΓL = (ZL − Z0)/(ZL + Z0) of what reaches it and the source
   ΓS = (Rs − Z0)/(Rs + Z0) of what comes back, so the line carries, by d'Alembert,
   V(x, t) = Σn (ΓS ΓL)^n [f(t − x − 2n) + ΓL f(t − 2 + x − 2n)], with f the launched wave in units of V+. */

/** Open: JSON has no Infinity, so the pages pass this stand-in, which no other value reaches. */
export const OPEN = 1e9;
/** The loads the figures offer, in Z0. */
export const LOADS = [0, 1 / 3, 0.5, 1, 2, 3, OPEN];

/** The reflection coefficient of r times Z0. */
export const gamma = (r: number): number => (r >= OPEN ? 1 : (r - 1) / (r + 1));

/** A number as the page writes it: a true minus, two decimals at most, no trailing zeros. */
export const signed = (n: number): string =>
	`${n < 0 ? "−" : ""}${Math.abs(n)
		.toFixed(2)
		.replace(/\.?0+$/, "")}`;

/** A load as the page names it: short, open, Z₀, or a fraction or multiple of it. */
export function loadName(r: number): string {
	if (r >= OPEN) {
		return "open";
	}
	if (r === 0) {
		return "short";
	}
	const names: Record<string, string> = { "0.33": "⅓ Z₀", "0.5": "½ Z₀", "1": "Z₀" };
	return names[signed(r)] ?? `${signed(r)} Z₀`;
}

export const LOAD_TEXTS = LOADS.map((r) => `${loadName(r)} · Γ ${signed(gamma(r))}`);

/** A pulse's width, in T. */
export const WIDTH = 0.28;

/** The launched wave at its start, in V+: a smooth pulse of width `w`, or a step (w >= OPEN) with a short smooth rise. */
export function launched(tau: number, w = WIDTH): number {
	if (tau <= 0) {
		return 0;
	}
	if (w >= OPEN) {
		const u = Math.min(tau / 0.06, 1);
		return u * u * (3 - 2 * u);
	}
	return tau >= w ? 0 : Math.sin((Math.PI * tau) / w) ** 2;
}

export interface Line {
	/** The load's and the source's reflection coefficients. */
	gl: number;
	gs?: number;
	/** The launched pulse's width in T; OPEN for a step. */
	w?: number;
}

/** The waves at x and t: every forward wave summed (towards the load), every backward one (towards the source), their total,
    and the first of each alone. */
export function waves(x: number, t: number, line: Line) {
	const { gl, gs = 0, w = WIDTH } = line;
	let forward = 0;
	let backward = 0;
	let k = 1;
	for (let n = 0; t - x - 2 * n > -1 && Math.abs(k) > 1e-4; n++) {
		forward += k * launched(t - x - 2 * n, w);
		backward += k * gl * launched(t - 2 + x - 2 * n, w);
		k *= gs * gl;
	}
	return {
		total: forward + backward,
		forward,
		backward,
		incident: launched(t - x, w),
		reflected: gl * launched(t - 2 + x, w),
	};
}
