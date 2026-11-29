/* The 2D drawing a Stage's view carries, named as kit scene's: line, dot, label and arrow in canvas CSS pixels, styled in tokens.
   Each call draws at once and leaves the context as it was. */

/** How a 2D part is drawn: colours are tokens ("--info") or CSS colours. */
export interface PenStyle {
	/** The stroke, and a dot's or arrowhead's fill (default --ink). */
	color?: string;
	/** A line's area (the points closed into a polygon), or a dot's fill. */
	fill?: string;
	width?: number;
	dash?: number[];
	alpha?: number;
	/** A dot's radius (4). */
	r?: number;
	/** A label's text size (13) and weight (400). */
	size?: number;
	weight?: number;
	align?: CanvasTextAlign;
	baseline?: CanvasTextBaseline;
	/** A label's outline in the page's tone, so it reads over lines (default true). */
	halo?: boolean;
}

export interface Pen {
	line(points: [number, number][], style?: PenStyle): void;
	dot(x: number, y: number, style?: PenStyle): void;
	/** Returns the text's width, for a run of labels in several tones. */
	label(text: string, x: number, y: number, style?: PenStyle): number;
	arrow(x0: number, y0: number, x1: number, y1: number, style?: PenStyle): void;
}

/** The pen for `ctx`, reading colours through `color` (the Stage theme's). */
export function pen(
	ctx: CanvasRenderingContext2D,
	color: (token: string) => string,
	font: string,
): Pen {
	const styled = (style: PenStyle, draw: () => void) => {
		ctx.save();
		ctx.globalAlpha = style.alpha ?? 1;
		ctx.lineWidth = style.width ?? 1.5;
		ctx.setLineDash(style.dash ?? []);
		ctx.lineCap = "round";
		ctx.lineJoin = "round";
		ctx.strokeStyle = ctx.fillStyle = color(style.color ?? "--ink");
		draw();
		ctx.restore();
	};
	const trace = (points: [number, number][]) => {
		ctx.beginPath();
		for (const [x, y] of points) {
			ctx.lineTo(x, y);
		}
	};
	return {
		line(points, style = {}) {
			styled(style, () => {
				trace(points);
				if (style.fill) {
					ctx.fillStyle = color(style.fill);
					ctx.fill();
				}
				if (style.color || !style.fill) {
					ctx.stroke();
				}
			});
		},
		dot(x, y, style = {}) {
			styled(style, () => {
				ctx.beginPath();
				ctx.arc(x, y, style.r ?? 4, 0, 2 * Math.PI);
				ctx.fillStyle = color(style.fill ?? style.color ?? "--ink");
				ctx.fill();
				if (style.fill && style.color) {
					ctx.stroke();
				}
			});
		},
		label(text, x, y, style = {}) {
			let width = 0;
			styled(style, () => {
				ctx.font = `${style.weight ?? 400} ${style.size ?? 13}px ${font}`;
				ctx.textAlign = style.align ?? "center";
				ctx.textBaseline = style.baseline ?? "middle";
				if (style.halo !== false) {
					ctx.lineWidth = 3;
					ctx.strokeStyle = color("--bg");
					ctx.strokeText(text, x, y);
				}
				ctx.fillText(text, x, y);
				width = ctx.measureText(text).width;
			});
			return width;
		},
		arrow(x0, y0, x1, y1, style = {}) {
			const head = 3 * (style.width ?? 1.5) + 5;
			const len = Math.hypot(x1 - x0, y1 - y0);
			if (len < 1) {
				return;
			}
			// Along the arrow, scaled to the head.
			const [ux, uy] = [((x1 - x0) / len) * head, ((y1 - y0) / len) * head];
			styled(style, () => {
				if (len > head) {
					trace([
						[x0, y0],
						[x1 - ux * 0.8, y1 - uy * 0.8],
					]);
					ctx.stroke();
				}
				const [bx, by] = [x1 - ux, y1 - uy];
				ctx.setLineDash([]);
				trace([
					[x1, y1],
					[bx - uy * 0.45, by + ux * 0.45],
					[bx + uy * 0.45, by - ux * 0.45],
				]);
				ctx.fill();
			});
		},
	};
}
