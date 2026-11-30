/* scene: draws a small 3D scene on a Stage's or Sim's canvas, in the page's tokens: lines, arrows, flat-shaded polygons, tubes
   (wires), dots and labels, seen through an orbit camera and drawn far to near (painter's order; labels last, on top).
   const s = scene(view, undefined, { fit: [[-1, 0, -1], [1, 1, 1]] }); // camera: view.camera if a Sim orbits, else yaw -30,
                                                              // pitch 20; fit: these points fill the canvas
   s.poly([[-1, 0, -1], [1, 0, -1], [1, 0, 1], [-1, 0, 1]], { fill: "--accent-soft" });
   s.tube([[0, 0, 0], [0, 1, 0], [1, 1, 0]], 0.05, { fill: "--warn" });
   s.arrow([0, 0, 0], [0, 0, 1], { color: "--info" });
   s.label("B", [0, 0, 1.15]);
   s.flush();                                                 // nothing shows until flush
     Vec3       [x, y, z] in world units: y up, z toward the reader at yaw 0, pitch 0; [-1, 1] fits the canvas at zoom 1
     camera     { yaw, pitch } in degrees (yaw turns about y, pitch looks down from above), zoom (1), distance (6: the
                perspective's strength; Infinity draws it orthographic); an argument wins over view.camera
     fit        { fit: [p, ...], margin?, fade? }: those points, as the camera sees them, fill the canvas less margin px (12, or
                [top, right, bottom, left]); give the extremes of all the scene can draw, so nothing moves as it animates; zoom
                scales the fit. In an orbiting Sim the scene never grows past the size the authored camera (view.authored)
                gives it, so a turn does not zoom in; it shrinks only to stay whole. fade (0 to 1): a depth cue, strokes drawn fainter with depth,
                the farthest at 1 − fade of their alpha (the fit's depth, else the scene's)
     style      color (strokes, default --ink), fill (faces, default --accent), width (1.5), dash, alpha, shade (false: flat
                fill), size (label text, 13), align (label, center), offset ([dx, dy] px, a label's); colours are tokens ("--info") or CSS colours
     point(p)   [x, y, depth] in canvas CSS pixels (depth grows toward the reader), for 2D drawing over the scene
   An orbit prop is JSON: draw orthographic (line art that seen end-on is the flat figure) with scene(view, { ...view.camera,
   distance: Infinity }). Faces are lit from the upper left and show both sides; a tube's far side is left out. Each part sorts by its middle's depth,
   so split a large face that lines or other faces cross. */
import { arrow, haloText, inked } from "./parts/ink.ts";

export type Vec3 = [number, number, number];

export interface Camera {
	yaw: number;
	pitch: number;
	zoom?: number;
	distance?: number;
}

/**
 * What scene reads of a Stage's view (leaves/stage.tsx's StageView, which it takes as it is), written out so this module needs
 * no JSX to typecheck and Bun-typed tests can import it.
 */
interface StageView {
	ctx: CanvasRenderingContext2D;
	w: number;
	h: number;
	theme: {
		color: (token: string) => string;
		rgb: (token: string) => number[];
		font: string;
		dark: boolean;
	};
}

export interface SceneStyle {
	color?: string;
	fill?: string;
	width?: number;
	dash?: number[];
	alpha?: number;
	shade?: boolean;
	size?: number;
	align?: CanvasTextAlign;
	offset?: [number, number];
}

export interface Scene {
	point(p: Vec3): [x: number, y: number, depth: number];
	line(pts: Vec3[], style?: SceneStyle): void;
	arrow(from: Vec3, to: Vec3, style?: SceneStyle): void;
	poly(pts: Vec3[], style?: SceneStyle): void;
	tube(path: Vec3[], r: number, style?: SceneStyle & { sides?: number }): void;
	dot(p: Vec3, r: number, style?: SceneStyle): void;
	label(text: string, p: Vec3, style?: SceneStyle): void;
	flush(): void;
}

const DEG = Math.PI / 180;
const add = (a: Vec3, b: Vec3, k = 1): Vec3 => [a[0] + k * b[0], a[1] + k * b[1], a[2] + k * b[2]];
const dot3 = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [
	a[1] * b[2] - a[2] * b[1],
	a[2] * b[0] - a[0] * b[2],
	a[0] * b[1] - a[1] * b[0],
];
const unit = (a: Vec3): Vec3 => add([0, 0, 0], a, 1 / (Math.hypot(...a) || 1));
const mean = (vs: Vec3[]): Vec3 => vs.reduce((m, v) => add(m, v, 1 / vs.length), [0, 0, 0]);
/**
 * The light's direction in view space, a unit vector: from the upper left and a little in front, so it turns with the camera.
 * Written as numbers, not computed, so the module has no top-level call and a page that never uses it leaves it out.
 */
const LIGHT: Vec3 = [-0.48, 0.72, 0.5];

/**
 * The rings of a tube around `path`: per point, `sides` offsets of length r, turned along the path by parallel transport so the
 * quads between rings do not twist.
 */
function rings(path: Vec3[], r: number, sides: number): Vec3[][] {
	let u: Vec3 = [0, 0, 0];
	return path.map((p, i) => {
		const t = unit(
			add(path[Math.min(i + 1, path.length - 1)] ?? p, path[Math.max(i - 1, 0)] ?? p, -1),
		);
		if (i === 0) {
			u = cross(t, Math.abs(t[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]);
		}
		u = unit(add(u, t, -dot3(u, t)));
		const v = cross(t, u);
		return Array.from({ length: sides }, (_, j) => {
			const a = (2 * Math.PI * j) / sides;
			return add(add([0, 0, 0], u, r * Math.cos(a)), v, r * Math.sin(a));
		});
	});
}

type Screen = [x: number, y: number, depth: number];

/** The camera's maths and the queue of what to draw, shared by the primitives. */
interface Env {
	view: StageView;
	/** World to view space: x right, y up, z toward the reader (a rotation only, so it turns directions too). */
	turn: (p: Vec3) => Vec3;
	/** View space to canvas CSS pixels, the depth kept. */
	screen: (v: Vec3) => Screen;
	/** From a view-space point toward the eye. */
	eye: (v: Vec3) => Vec3;
	/** Queues `draw` at `depth` with the style's stroke, width, dash and alpha set; a stroke's alpha takes the depth cue. */
	queue: (depth: number, style: SceneStyle, draw: () => void, stroke?: boolean) => void;
	trace: (pts: number[][], close?: boolean) => void;
}

export interface SceneFit {
	/** A depth cue from 0 to 1: lines, arrows and dots fade with depth, the farthest drawn at 1 − fade of their alpha. */
	fade?: number;
	/** Points in world units the scene is scaled and moved to fill the canvas with, as the camera sees them: the extremes of
	    everything it can draw (a box's corners, a curve's highest point). */
	fit?: Vec3[];
	/** Room left round the fitted points in CSS pixels, or [top, right, bottom, left] (default 12). */
	margin?: number | [number, number, number, number];
}

/** The points' bounds as the camera sees them before scaling: [left, top, right, bottom], y up. */
function seen(points: Vec3[], turn: (p: Vec3) => Vec3, persp: (z: number) => number) {
	const box = [Infinity, -Infinity, -Infinity, Infinity];
	for (const p of points) {
		const [x, y, z] = turn(p);
		const f = persp(z);
		box[0] = Math.min(box[0] ?? 0, f * x);
		box[1] = Math.max(box[1] ?? 0, f * y);
		box[2] = Math.max(box[2] ?? 0, f * x);
		box[3] = Math.min(box[3] ?? 0, f * y);
	}
	return box as [number, number, number, number];
}

/** World to view space at yaw and pitch (degrees): a rotation only. */
function rotation(yaw: number, pitch: number) {
	const sin = (a: number) => Math.sin(a * DEG);
	const [sy, cy, sp, cp] = [sin(yaw), sin(yaw + 90), sin(pitch), sin(pitch + 90)];
	return ([x, y, z]: Vec3): Vec3 => {
		const zr = x * sy + z * cy;
		return [x * cy - z * sy, y * cp - zr * sp, y * sp + zr * cp];
	};
}

type Persp = (z: number) => number;

/**
 * The scale and origin that make `fit` fill the canvas less its margin as `turn` sees it; with `home` (the authored camera's
 * rotation), no larger than `home` would draw it, so turning the camera never zooms in: the scene keeps its authored size and
 * shrinks only to stay whole, centred.
 */
function framed(
	view: StageView,
	framing: SceneFit & { fit: Vec3[] },
	zoom: number,
	persp: Persp,
	turn: (p: Vec3) => Vec3,
	home?: (p: Vec3) => Vec3,
) {
	const { w, h } = view;
	const m = framing.margin ?? 12;
	const [top, right, bottom, left] = typeof m === "number" ? [m, m, m, m] : m;
	const [bw, bh] = [Math.max(w - left - right, 1), Math.max(h - top - bottom, 1)];
	const fill = ([l, t, r, b]: [number, number, number, number]) =>
		zoom * Math.min(bw / Math.max(r - l, 1e-9), bh / Math.max(t - b, 1e-9));
	const [l, t, r, b] = seen(framing.fit, turn, persp);
	const scale = Math.min(
		fill([l, t, r, b]),
		home ? fill(seen(framing.fit, home, persp)) : Infinity,
	);
	return {
		scale,
		ox: left + bw / 2 - (scale * (l + r)) / 2,
		oy: top + bh / 2 + (scale * (t + b)) / 2,
	};
}

function camera(
	view: StageView & { camera?: Camera; authored?: Camera },
	cam?: Camera,
	framing: SceneFit = {},
) {
	const { w, h } = view;
	const { yaw, pitch, zoom = 1, distance = 6 } = cam ?? view.camera ?? { yaw: -30, pitch: 20 };
	const far = Number.isFinite(distance);
	const persp = (z: number) => (far ? distance / Math.max(distance - z, distance / 20) : 1);
	const turn = rotation(yaw, pitch);
	let [scale, ox, oy] = [(zoom * Math.min(w, h)) / 4, w / 2, h / 2];
	if (framing.fit?.length) {
		const home = view.authored;
		const from =
			home && (home.yaw !== yaw || home.pitch !== pitch)
				? rotation(home.yaw, home.pitch)
				: undefined;
		({ scale, ox, oy } = framed(view, { ...framing, fit: framing.fit }, zoom, persp, turn, from));
	}
	return {
		turn,
		screen: ([x, y, z]: Vec3): Screen => {
			const f = persp(z);
			return [ox + scale * f * x, oy - scale * f * y, z];
		},
		eye: (c: Vec3): Vec3 => (far ? [-c[0], -c[1], distance - c[2]] : [0, 0, 1]),
	};
}

/** A queued part: its depth, whether the depth cue fades it, and its paint at an alpha factor. */
type Item = [depth: number, stroke: boolean, paint: (k: number) => void];

function painter({ ctx, theme }: StageView, items: Item[]) {
	return {
		queue: (depth: number, style: SceneStyle, draw: () => void, stroke = false) => {
			const color = theme.color(style.color ?? "--ink");
			items.push([
				depth,
				stroke,
				(k) =>
					inked(ctx, k === 1 ? style : { ...style, alpha: k * (style.alpha ?? 1) }, color, draw),
			]);
		},
		trace: (pts: number[][], close = false) => {
			ctx.beginPath();
			for (const [x = 0, y = 0] of pts) {
				ctx.lineTo(x, y);
			}
			if (close) {
				ctx.closePath();
			}
		},
	};
}

/**
 * Flat Lambert: the token's colour as it is where the face turns halfway to the light, mixed up to 30% toward white facing it
 * and up to 40% toward the shadow facing away: black on a light page, the tone under a dark one, so a dark page never draws black.
 */
function lit({ theme }: StageView, token: string, n: Vec3): string {
	const s = 2 * Math.max(0, dot3(n, LIGHT)) - 1;
	const [to, k] =
		s > 0 ? [[255, 255, 255], 0.3 * s] : [theme.dark ? theme.rgb("--bg") : [0, 0, 0], -0.4 * s];
	return `rgb(${theme
		.rgb(token)
		.map((c, i) => Math.round(c + k * ((to[i] ?? 0) - c)))
		.join(",")})`;
}

/** A face given in view space with its normal toward the reader; without a color its own fill hides the seams. */
function face(env: Env, vs: Vec3[], n: Vec3, style: SceneStyle) {
	const { ctx, theme } = env.view;
	env.queue(mean(vs)[2], style, () => {
		const token = style.fill ?? "--accent";
		const fill = style.shade === false ? theme.color(token) : lit(env.view, token, n);
		env.trace(vs.map(env.screen), true);
		ctx.fillStyle = fill;
		ctx.fill();
		// An opaque face is outlined in its own fill, a pixel wide, so neighbouring faces leave no light seam between them.
		if (!style.color) {
			ctx.strokeStyle = fill;
			ctx.lineWidth = 1;
		}
		if (style.color || (style.alpha ?? 1) >= 1) {
			ctx.stroke();
		}
	});
}

function faces(env: Env): Pick<Scene, "poly" | "tube"> {
	const { turn, eye } = env;
	return {
		poly(pts, style = {}) {
			const vs = pts.map(turn);
			// Newell's normal, turned toward the reader: an open polygon shows both sides.
			const n = unit(
				vs.reduce<Vec3>((m, v, i) => add(m, cross(v, vs[(i + 1) % vs.length] ?? v)), [0, 0, 0]),
			);
			face(env, vs, dot3(n, eye(mean(vs))) < 0 ? add([0, 0, 0], n, -1) : n, style);
		},
		tube(path, r, style = {}) {
			const sides = style.sides ?? 8;
			const ring = rings(path, r, sides);
			for (let i = 1; i < path.length; i++) {
				for (let j = 0; j < sides; j++) {
					const k = (j + 1) % sides;
					const offsets = [
						ring[i - 1]?.[j],
						ring[i - 1]?.[k],
						ring[i]?.[k],
						ring[i]?.[j],
					] as Vec3[];
					const vs = offsets.map((o, c) => turn(add(path[c < 2 ? i - 1 : i] ?? o, o)));
					const n = unit(turn(mean(offsets)));
					// The far side of a closed tube is hidden by its near side: left out.
					if (dot3(n, eye(mean(vs))) > 0) {
						face(env, vs, n, style);
					}
				}
			}
		},
	};
}

function strokes(env: Env, point: (p: Vec3) => Screen): Pick<Scene, "line" | "arrow" | "dot"> {
	const { queue, trace } = env;
	const { ctx, theme } = env.view;
	return {
		line(pts, style = {}) {
			const ps = pts.map(point);
			for (let i = 1; i < ps.length; i++) {
				const [a = [0, 0, 0], b = a] = [ps[i - 1], ps[i]];
				queue(
					(a[2] + b[2]) / 2,
					style,
					() => {
						trace([a, b]);
						ctx.stroke();
					},
					true,
				);
			}
		},
		arrow(from, to, style = {}) {
			const [a, b] = [point(from), point(to)];
			queue(
				(a[2] + b[2]) / 2,
				style,
				() => arrow(ctx, trace, [a[0], a[1], b[0], b[1]], style.width),
				true,
			);
		},
		dot(p, r, style = {}) {
			const [x, y, z] = point(p);
			queue(
				z,
				style,
				() => {
					ctx.beginPath();
					ctx.arc(x, y, r, 0, 2 * Math.PI);
					ctx.fillStyle = theme.color(style.fill ?? style.color ?? "--ink");
					ctx.fill();
					if (style.fill && style.color) {
						ctx.stroke();
					}
				},
				true,
			);
		},
	};
}

/** The nearest and farthest of `zs` (depth grows toward the reader). */
function depths(zs: number[]): [near: number, far: number] {
	let [near, far] = [-Infinity, Infinity];
	for (const z of zs) {
		near = Math.max(near, z);
		far = Math.min(far, z);
	}
	return [near, far];
}

/**
 * A scene drawn into `view`'s canvas through `cam`, else `view.camera`, else yaw -30 and pitch 20; with `fit`, scaled so those
 * points fill the canvas.
 */
export function scene(
	view: StageView & { camera?: Camera; authored?: Camera },
	cam?: Camera,
	framing?: SceneFit,
): Scene {
	const { ctx, theme } = view;
	const items: Item[] = [];
	const labels: (() => void)[] = [];
	const env: Env = { view, ...camera(view, cam, framing), ...painter(view, items) };
	const point = (p: Vec3) => env.screen(env.turn(p));
	const fade = Math.min(1, Math.max(0, framing?.fade ?? 0));
	/** The depths the cue spans, nearest first: the fit's, else (null) the queued parts' at flush. */
	const span = fade && framing?.fit?.length ? depths(framing.fit.map((p) => point(p)[2])) : null;
	return {
		point,
		...strokes(env, point),
		...faces(env),
		label(text, p, style = {}) {
			const [px, py] = point(p);
			const [x, y] = [px + (style.offset?.[0] ?? 0), py + (style.offset?.[1] ?? 0)];
			labels.push(() => {
				ctx.save();
				ctx.globalAlpha = style.alpha ?? 1;
				ctx.font = `${style.size ?? 13}px ${theme.font}`;
				ctx.textAlign = style.align ?? "center";
				ctx.textBaseline = "middle";
				ctx.fillStyle = theme.color(style.color ?? "--ink");
				haloText(ctx, text, x, y, theme.color("--bg"));
				ctx.restore();
			});
		},
		// Far first; labels after everything, so a label is never hidden behind the part it names.
		flush() {
			items.sort((a, b) => a[0] - b[0]);
			const [near, far] = span ?? depths(items.map((item) => item[0]));
			for (const [depth, stroke, paint] of items) {
				const k = stroke && fade && near > far ? 1 - (fade * (near - depth)) / (near - far) : 1;
				paint(Math.min(1, Math.max(1 - fade, k)));
			}
			for (const paint of labels) {
				paint();
			}
			items.length = 0;
			labels.length = 0;
		},
	};
}
