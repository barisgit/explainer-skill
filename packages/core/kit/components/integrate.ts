/* integrate: one fixed step of the classic Runge-Kutta method (RK4) over a state vector, for a Sim's step when the motion has
   no closed form (a double pendulum, an orbit, a charge in a field).
   type Swing = [angle: number, speed: number];
   export const swingInit = (): Swing => [1, 0];
   export const swingStep = (s: Swing, dt: number, p: SimValues): Swing =>
     rk4((y) => [y[1], -(9.8 / (p.len ?? 1)) * Math.sin(y[0])], s, dt);
     rk4(f, y, dt, t?)  y advanced by dt along dy/dt = f(y, t): a new array, y unchanged; t (0) only reaches f
   y may be a tuple type (its parts named, read unchecked, and the step returns that type) or number[]; f returns plain numbers. The error per step falls as dt⁵, so the Sim's
   default steps (maxDt 1/60) keep an orbit's energy for minutes; halve maxDt when it drifts. Pure maths: no page needed. */

/** dy/dt at y and time t: one number per number of y (any number array, so f need not restate y's tuple type). */
export type Derivative<Y extends number[]> = (y: Y, t: number) => readonly number[];

/** y + k·h, element by element. */
const ahead = <Y extends number[]>(y: Y, k: readonly number[], h: number): Y =>
	y.map((v, i) => v + (k[i] ?? 0) * h) as Y;

/** One RK4 step: y at t advanced by dt along f. */
export function rk4<Y extends number[]>(f: Derivative<Y>, y: Y, dt: number, t = 0): Y {
	const k1 = f(y, t);
	const k2 = f(ahead(y, k1, dt / 2), t + dt / 2);
	const k3 = f(ahead(y, k2, dt / 2), t + dt / 2);
	const k4 = f(ahead(y, k3, dt), t + dt);
	return y.map(
		(v, i) => v + (dt / 6) * ((k1[i] ?? 0) + 2 * (k2[i] ?? 0) + 2 * (k3[i] ?? 0) + (k4[i] ?? 0)),
	) as Y;
}
