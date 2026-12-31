/* What the view's pen and kit scene draw alike, in canvas CSS pixels: a styled stroke, an arrow, and a label outlined in the page's
   tone so it reads over lines. */

/** Runs `draw` with the style's stroke and fill in `color`, width (1.5), dash, alpha and round ends, then puts the context back. */
export function inked(
	ctx: CanvasRenderingContext2D,
	style: { width?: number | undefined; dash?: number[] | undefined; alpha?: number | undefined },
	color: string,
	draw: () => void,
) {
	ctx.save();
	ctx.globalAlpha = style.alpha ?? 1;
	ctx.lineWidth = style.width ?? 1.5;
	ctx.setLineDash(style.dash ?? []);
	ctx.lineCap = "round";
	ctx.lineJoin = "round";
	ctx.strokeStyle = ctx.fillStyle = color;
	draw();
	ctx.restore();
}

/**
 * An arrow from (x0, y0) to (x1, y1) in the stroke's colour, its head sized to the line's `width`, through `trace` (a path along
 * points): the shaft stops inside the head and is left out when the arrow is no longer than its head; nothing under a pixel.
 */
export function arrow(
	ctx: CanvasRenderingContext2D,
	trace: (points: [number, number][]) => void,
	[x0, y0, x1, y1]: [number, number, number, number],
	width = 1.5,
) {
	const head = 3 * width + 5;
	const len = Math.hypot(x1 - x0, y1 - y0);
	if (len < 1) {
		return;
	}
	// Along the arrow, scaled to the head.
	const [ux, uy] = [((x1 - x0) / len) * head, ((y1 - y0) / len) * head];
	const [bx, by] = [x1 - ux, y1 - uy];
	if (len > head) {
		trace([
			[x0, y0],
			[x1 - ux * 0.8, y1 - uy * 0.8],
		]);
		ctx.stroke();
	}
	trace([
		[x1, y1],
		[bx - uy * 0.45, by + ux * 0.45],
		[bx + uy * 0.45, by - ux * 0.45],
	]);
	ctx.fillStyle = ctx.strokeStyle;
	ctx.fill();
}

/** `text` filled at (x, y) in the fill set, outlined first in `halo` (the page's tone) unless that is undefined. */
export function haloText(
	ctx: CanvasRenderingContext2D,
	text: string,
	x: number,
	y: number,
	halo: string | undefined,
) {
	if (halo !== undefined) {
		ctx.lineJoin = "round";
		ctx.lineWidth = 3;
		ctx.strokeStyle = halo;
		ctx.strokeText(text, x, y);
	}
	ctx.fillText(text, x, y);
}
