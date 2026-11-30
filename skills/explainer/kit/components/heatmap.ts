/* heatmap: paints a quantity over a Sim's or Stage's canvas as a colour ramp between tokens (a temperature, a potential, a
   pressure), sampled on a coarse grid and smoothed between samples, so a full canvas costs a few thousand calls of f.
   heatmap(view, (x, y) => Math.tanh(potential(charges, x, y) * 40), { range: [-1, 1], colors: ["--info", "--bg", "--accent"] });
     f       (x, y) => the value at a point in canvas CSS pixels; NaN leaves the point clear
     range   [low, high] the ramp's ends (default [0, 1]); values beyond take the end's colour
     colors  tokens or CSS colours spread evenly along the ramp (default ["--bg", "--accent"]); a quantity with a sign reads
             best diverging through "--bg" at 0
     cell    the samples' spacing in CSS pixels (8): smaller is sharper and slower
     alpha   the ramp's opacity over what is drawn already (1)
   Draw it first, then the lines and labels over it. A value growing without bound near a point (a charge's potential)
   needs squashing, as tanh does above, or the ramp is all one end. */

/** What heatmap reads of a Stage's view, written out so this module needs no JSX to typecheck (as kit scene does). */
interface HeatView {
	ctx: CanvasRenderingContext2D;
	w: number;
	h: number;
	theme: { rgb: (token: string) => number[] };
}

export interface HeatmapOptions {
	range?: [number, number];
	colors?: string[];
	cell?: number;
	alpha?: number;
}

/**
 * RGBA bytes for `values`, each placed on the ramp through `stops` (sRGB triples, evenly spaced) between `range`'s ends,
 * clamped; NaN is transparent.
 */
export function rampBytes(
	values: ArrayLike<number>,
	range: [number, number],
	stops: number[][],
): Uint8ClampedArray<ArrayBuffer> {
	const out = new Uint8ClampedArray(values.length * 4);
	const [lo, hi] = range;
	const spans = Math.max(1, stops.length - 1);
	for (let i = 0; i < values.length; i++) {
		const v = values[i] ?? Number.NaN;
		if (Number.isNaN(v)) {
			continue;
		}
		const f = Math.min(1, Math.max(0, hi === lo ? 0 : (v - lo) / (hi - lo))) * spans;
		const k = Math.min(spans - 1, Math.floor(f));
		const a = stops[k] ?? [0, 0, 0];
		const b = stops[k + 1] ?? a;
		const u = f - k;
		for (let c = 0; c < 3; c++) {
			out[i * 4 + c] = (a[c] ?? 0) + ((b[c] ?? 0) - (a[c] ?? 0)) * u;
		}
		out[i * 4 + 3] = 255;
	}
	return out;
}

/** The small canvas the samples are put on before they are scaled up: one per page, reused. */
let scratch: HTMLCanvasElement | undefined;

/** Paints f over the view's canvas as a smooth colour ramp. */
export function heatmap(
	view: HeatView,
	f: (x: number, y: number) => number,
	options: HeatmapOptions = {},
): void {
	const cell = Math.max(1, options.cell ?? 8);
	const cols = Math.ceil(view.w / cell) + 1;
	const rows = Math.ceil(view.h / cell) + 1;
	const values = new Float64Array(cols * rows);
	for (let j = 0; j < rows; j++) {
		for (let i = 0; i < cols; i++) {
			values[j * cols + i] = f(i * cell, j * cell);
		}
	}
	const stops = (options.colors ?? ["--bg", "--accent"]).map((token) => view.theme.rgb(token));
	const bytes = rampBytes(values, options.range ?? [0, 1], stops);
	scratch ??= document.createElement("canvas");
	scratch.width = cols;
	scratch.height = rows;
	scratch.getContext("2d")?.putImageData(new ImageData(bytes, cols, rows), 0, 0);
	const { ctx } = view;
	ctx.save();
	ctx.globalAlpha = options.alpha ?? 1;
	ctx.imageSmoothingEnabled = true;
	ctx.imageSmoothingQuality = "high";
	// Sample (i, j) sits at (i·cell, j·cell): each source pixel's centre lands there.
	ctx.drawImage(scratch, -cell / 2, -cell / 2, cols * cell, rows * cell);
	ctx.restore();
}
