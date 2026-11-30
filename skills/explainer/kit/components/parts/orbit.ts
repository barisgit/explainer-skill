/* Sim's orbit: dragging the canvas turns its camera (yaw with the pointer across, pitch with it up and down), which keeps turning
   a moment after release unless the reader asked for reduced motion; arrow keys turn it by steps, and Home, Enter or Space turn it back to the authored camera. The scene helper draws with it. */
import type { StagePointer } from "../leaves/stage.tsx";
import type { Camera } from "../scene.ts";

/** Degrees the camera turns per CSS pixel dragged, and per arrow key (Shift: three times). */
const PER_PX = 0.4;
const PER_KEY = 6;
/** How fast a released spin slows: its speed falls by e every this many milliseconds, and stops below MIN_SPEED (°/ms). */
const DECAY_MS = 350;
const MIN_SPEED = 0.004;

export interface Orbit {
	camera: Camera;
	/** The spin's speed in degrees per millisecond, kept while dragging so release can carry it on. */
	vx: number;
	vy: number;
	at: number;
	from?: { x: number; y: number } | undefined;
}

export const orbitStart = (camera: Camera): Orbit => ({
	camera: { ...camera },
	vx: 0,
	vy: 0,
	at: 0,
});

const clampPitch = (pitch: number) => Math.min(89, Math.max(-89, pitch));

function turn(o: Orbit, dYaw: number, dPitch: number) {
	o.camera = {
		...o.camera,
		yaw: o.camera.yaw + dYaw,
		pitch: clampPitch(o.camera.pitch + dPitch),
	};
}

/** A pointer on the canvas: a drag turns the camera; true when it moved, so the canvas draws again. */
export function orbitPointer(o: Orbit, e: StagePointer, now: number): boolean {
	if (e.kind === "down") {
		o.from = { x: e.x, y: e.y };
		o.vx = 0;
		o.vy = 0;
		o.at = now;
		return false;
	}
	const from = o.from;
	if (!from) {
		return false;
	}
	if (e.kind === "move") {
		// Like a ball held under the pointer: the near side follows the drag (a larger yaw turns the near side left).
		const dYaw = (from.x - e.x) * PER_PX;
		const dPitch = (e.y - from.y) * PER_PX;
		const dt = Math.max(1, now - o.at);
		// The speed of the last moves, smoothed, so a pause before release leaves little spin.
		o.vx = 0.6 * (dYaw / dt) + 0.4 * o.vx;
		o.vy = 0.6 * (dPitch / dt) + 0.4 * o.vy;
		o.at = now;
		o.from = { x: e.x, y: e.y };
		turn(o, dYaw, dPitch);
		return true;
	}
	o.from = undefined;
	// A release after a pause carries no spin, and a cancelled press none at all.
	if (e.kind === "cancel" || now - o.at > 80) {
		o.vx = 0;
		o.vy = 0;
	}
	o.at = now;
	return false;
}

/** Carries a released spin on to `now`; true while it still turns. `still` (reduced motion) stops it at once. */
export function orbitSpin(o: Orbit, now: number, still: boolean): boolean {
	if (o.from || still || Math.hypot(o.vx, o.vy) < MIN_SPEED) {
		o.vx = 0;
		o.vy = 0;
		return false;
	}
	const dt = Math.min(50, now - o.at);
	o.at = now;
	turn(o, o.vx * dt, o.vy * dt);
	const keep = Math.exp(-dt / DECAY_MS);
	o.vx *= keep;
	o.vy *= keep;
	return true;
}

const KEYS: Record<string, [number, number]> = {
	ArrowLeft: [1, 0],
	ArrowRight: [-1, 0],
	ArrowUp: [0, -1],
	ArrowDown: [0, 1],
};

/** An arrow key turns the camera a step, and Home, Enter or Space bring back `authored`; true when the camera changed. */
export function orbitKey(o: Orbit, key: string, shift: boolean, authored: Camera): boolean {
	if (key === "Home" || key === "Enter" || key === " ") {
		o.camera = { ...authored };
		o.vx = 0;
		o.vy = 0;
		return true;
	}
	const k = KEYS[key];
	if (!k) {
		return false;
	}
	const by = PER_KEY * (shift ? 3 : 1);
	turn(o, k[0] * by, k[1] * by);
	return true;
}
